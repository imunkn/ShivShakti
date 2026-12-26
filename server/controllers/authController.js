import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, GstConfiguration } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';
import { signToken, setAuthCookie, clearAuthCookie } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';

export const loginSchema = z.object({
  identifier: z.string().min(1, 'Username or email is required.').trim(),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional().default(false),
});

export const registerSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  username: z.string().min(3).max(60).trim().toLowerCase(),
  email: z.string().email().max(160).trim().toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  role: z.enum(['admin', 'accountant', 'staff']).optional().default('staff'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Please provide a valid email address.').trim().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Invalid reset token.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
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
      businessName: config?.businessName || 'SHIVSHAKTI ENTERPRISE',
      tagline: config?.tagline || 'Construction Material Trading & Supply',
    },
  });
});

// Allows creating the very first Admin account ONLY when database has 0 users
export const setupAdmin = asyncHandler(async (req, res) => {
  const userCount = await User.countDocuments();
  if (userCount > 0) {
    throw new ApiError(403, 'Initial setup has already been completed. Please log in.');
  }

  const parsed = registerSchema.safeParse({ ...req.body, role: 'admin' });
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid setup data.');
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const user = await User.create({
    name: parsed.data.name,
    username: parsed.data.username,
    email: parsed.data.email,
    passwordHash,
    role: 'admin',
    isActive: true,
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
});

export const login = asyncHandler(async (req, res) => {
  const { identifier, password, rememberMe } = req.body;
  const normalized = identifier.toLowerCase();

  const user = await User.findOne({
    $or: [{ email: normalized }, { username: normalized }],
  }).select('+passwordHash');

  if (!user || !user.isActive) {
    throw new ApiError(401, 'Invalid username/email or password.');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid username/email or password.');
  }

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

  // Always return neutral success message to avoid account enumeration
  if (user && user.isActive) {
    const rawToken = crypto.randomBytes(24).toString('hex');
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

    // In development only, expose reset note via server log (never leak in prod response)
    if (process.env.NODE_ENV !== 'production') {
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
  if (!currentPassword || !newPassword || String(newPassword).length < 8) {
    throw new ApiError(400, 'Current password and new password (min 8 chars) are required.');
  }
  const user = await User.findById(req.user._id).select('+passwordHash');
  const match = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!match) {
    throw new ApiError(400, 'Current password is incorrect.');
  }
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  await user.save();

  await logAudit({
    req,
    action: 'update',
    entityType: 'User',
    entityId: user._id,
    entityRef: user.username,
    summary: `Password changed by ${user.username}`,
  });

  res.json({ success: true, message: 'Password changed successfully.' });
});

export const createUser = asyncHandler(async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid user data.');
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const user = await User.create({
    name: parsed.data.name,
    username: parsed.data.username,
    email: parsed.data.email,
    passwordHash,
    role: parsed.data.role,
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
