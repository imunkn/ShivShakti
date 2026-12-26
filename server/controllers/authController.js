import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, GstConfiguration, Counter } from '../models/index.js';
import { env } from '../config/env.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { signToken, setAuthCookie, clearAuthCookie } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';

// Precomputed valid bcrypt hash for constant-time dummy verification when user is not found
const DUMMY_PASSWORD_HASH = '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
const MAX_FAILED_ATTEMPTS = 8;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must not exceed 128 characters.')
  .refine((val) => /[a-z]/.test(val) && /[A-Z]/.test(val) && /[\d\W_]/.test(val), {
    message: 'Password must include uppercase, lowercase, and a number or symbol.',
  });

export const loginSchema = z.object({
  identifier: z.string().min(1, 'Username or email is required.').max(160).trim(),
  password: z.string().min(1, 'Password is required.').max(128),
  rememberMe: z.boolean().optional().default(false),
});

export const registerSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  username: z
    .string()
    .min(3)
    .max(60)
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]+$/, 'Username may contain only letters, numbers, dots, underscores, and hyphens.'),
  email: z.string().email().max(160).trim().toLowerCase(),
  password: strongPasswordSchema,
  role: z.enum(['admin', 'accountant', 'staff']).optional().default('staff'),
});

export const setupAdminSchema = registerSchema.omit({ role: true }).extend({
  setupSecret: z.string().max(256).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Please provide a valid email address.').max(160).trim().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Invalid reset token.').max(256),
  password: strongPasswordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(128),
  newPassword: strongPasswordSchema,
});

function sanitizeUser(user) {
  return {
    id: user._id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

export const getSetupStatus = asyncHandler(async (_req, res) => {
  const userCount = await User.countDocuments();
  const config = await GstConfiguration.findOne({ singletonKey: 'default' }).lean();
  res.json({
    success: true,
    data: {
      needsSetup: userCount === 0,
      requiresSetupSecret: Boolean(env.SETUP_SECRET),
      businessName: config?.businessName || 'SHIVSHAKTI ENTERPRISE',
      tagline: config?.tagline || 'Construction Material Trading & Supply',
      logo: config?.logo || { url: '', storageType: 'none' },
    },
  });
});

/**
 * Atomic one-time Admin Setup.
 * Uses Counter lock so concurrent requests cannot create multiple admins.
 */
export const setupAdmin = asyncHandler(async (req, res) => {
  if (env.SETUP_SECRET) {
    const provided = String(req.body?.setupSecret || '');
    const expected = env.SETUP_SECRET;
    const match =
      provided.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
    if (!match) {
      throw new ApiError(403, 'Valid deployment SETUP_SECRET is required for initial admin setup.');
    }
  }

  const userCount = await User.countDocuments();
  if (userCount > 0) {
    throw new ApiError(403, 'Initial setup has already been completed. Please log in.');
  }

  // Atomic lock prevents race conditions across simultaneous setup calls
  const lock = await Counter.findOneAndUpdate(
    { key: 'admin_setup_lock' },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );
  if (lock.seq > 1) {
    throw new ApiError(403, 'Initial setup is already in progress or completed.');
  }

  try {
    const passwordHash = await bcrypt.hash(req.body.password, 12);
    const user = await User.create({
      name: req.body.name,
      username: req.body.username,
      email: req.body.email,
      passwordHash,
      role: 'admin',
      isActive: true,
      tokenVersion: 0,
      lastLoginAt: new Date(),
    });

    await GstConfiguration.findOneAndUpdate(
      { singletonKey: 'default' },
      { $setOnInsert: { singletonKey: 'default', businessName: 'SHIVSHAKTI ENTERPRISE' } },
      { upsert: true, new: true }
    );

    const token = signToken(user, true);
    setAuthCookie(res, token, true);

    await logAudit({
      req,
      user,
      action: 'create',
      entityType: 'User',
      entityId: user._id,
      entityRef: user.username,
      summary: `Initial admin account created for ${user.email}`,
    });

    res.status(201).json({
      success: true,
      message: 'Admin account created successfully.',
      data: { user: sanitizeUser(user), token },
    });
  } catch (err) {
    // Release lock only if user creation itself failed before any user existed
    const countAfter = await User.countDocuments();
    if (countAfter === 0) {
      await Counter.updateOne({ key: 'admin_setup_lock' }, { $set: { seq: 0 } }).catch(() => {});
    }
    throw err;
  }
});

export const login = asyncHandler(async (req, res) => {
  const { identifier, password, rememberMe } = req.body;
  const normalized = identifier.toLowerCase();

  const user = await User.findOne({
    $or: [{ email: normalized }, { username: normalized }],
  }).select('+passwordHash');

  if (!user) {
    // Constant-time dummy comparison to prevent timing-based account enumeration
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    throw new ApiError(401, 'Invalid username/email or password.');
  }

  if (user.lockUntil && new Date(user.lockUntil) > new Date()) {
    throw new ApiError(423, 'Account temporarily locked due to repeated failed login attempts. Try again later.');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch || !user.isActive) {
    if (user.isActive) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      const update = { failedLoginAttempts: nextAttempts };
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        update.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
      }
      await User.updateOne({ _id: user._id }, { $set: update }).catch(() => {});
    }
    throw new ApiError(401, 'Invalid username/email or password.');
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  const token = signToken(user, rememberMe);
  setAuthCookie(res, token, rememberMe);

  await logAudit({
    req,
    user,
    action: 'login',
    entityType: 'User',
    entityId: user._id,
    entityRef: user.username,
    summary: `User ${user.username} logged in`,
  });

  res.json({
    success: true,
    message: 'Logged in successfully.',
    data: { user: sanitizeUser(user), token },
  });
});

export const logout = asyncHandler(async (req, res) => {
  if (req.user) {
    // Increment tokenVersion so any leaked/copied JWT is immediately invalidated
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } }).catch(() => {});
    await logAudit({
      req,
      user: req.user,
      action: 'logout',
      entityType: 'User',
      entityId: req.user._id,
      entityRef: req.user.username,
      summary: `User ${req.user.username} logged out`,
    });
  }
  clearAuthCookie(res);
  res.json({ success: true, message: 'Logged out successfully.' });
});

export const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: { user: sanitizeUser(req.user) },
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email });

  if (user && user.isActive) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashed = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.resetTokenHash = hashed;
    user.resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    await logAudit({
      req,
      user,
      action: 'update',
      entityType: 'User',
      entityId: user._id,
      entityRef: user.username,
      summary: `Password reset requested for ${user.email}`,
    });

    if (process.env.NODE_ENV === 'development') {
      console.log(`[DEV PASSWORD RESET TOKEN for ${user.email}]: ${rawToken}`);
    }
  }

  res.json({
    success: true,
    message:
      'If an account exists for that email, a password reset link/token has been generated. Contact your administrator if email delivery is not configured.',
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const hashed = crypto.createHash('sha256').update(token).digest('hex');

  const user = await User.findOne({
    resetTokenHash: hashed,
    resetTokenExpires: { $gt: new Date() },
  }).select('+resetTokenHash +resetTokenExpires');

  if (!user) {
    throw new ApiError(400, 'Reset token is invalid or has expired.');
  }

  user.passwordHash = await bcrypt.hash(password, 12);
  user.resetTokenHash = null;
  user.resetTokenExpires = null;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.passwordChangedAt = new Date();
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await logAudit({
    req,
    user,
    action: 'update',
    entityType: 'User',
    entityId: user._id,
    entityRef: user.username,
    summary: `Password reset completed for ${user.username}`,
  });

  res.json({ success: true, message: 'Password updated successfully. Please log in.' });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!user) throw new ApiError(404, 'User not found.');

  const match = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!match) {
    throw new ApiError(400, 'Current password is incorrect.');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.passwordChangedAt = new Date();
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  // Issue fresh token/cookie for current session while invalidating all old sessions
  const freshToken = signToken(user, false);
  setAuthCookie(res, freshToken, false);

  await logAudit({
    req,
    action: 'update',
    entityType: 'User',
    entityId: user._id,
    entityRef: user.username,
    summary: `Password changed by ${user.username}`,
  });

  res.json({ success: true, message: 'Password changed successfully.', data: { token: freshToken } });
});

export const createUser = asyncHandler(async (req, res) => {
  const passwordHash = await bcrypt.hash(req.body.password, 12);
  const user = await User.create({
    name: req.body.name,
    username: req.body.username,
    email: req.body.email,
    passwordHash,
    role: req.body.role,
  });

  await logAudit({
    req,
    action: 'create',
    entityType: 'User',
    entityId: user._id,
    entityRef: user.username,
    summary: `Created user ${user.username} (${user.role})`,
  });

  res.status(201).json({ success: true, data: sanitizeUser(user) });
});

export const listUsers = asyncHandler(async (_req, res) => {
  const users = await User.find().sort({ createdAt: -1 }).lean();
  res.json({ success: true, data: users.map(sanitizeUser) });
});
