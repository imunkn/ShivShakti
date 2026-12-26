import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/apiError.js';

export function signToken(user, rememberMe = false) {
  if (!env.JWT_SECRET) {
    throw new ApiError(500, 'Server JWT_SECRET is not configured.');
  }
  const expiresIn = rememberMe ? env.JWT_REMEMBER_EXPIRES_IN : env.JWT_EXPIRES_IN;
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      username: user.username,
      tv: user.tokenVersion ?? 0,
    },
    env.JWT_SECRET,
    { expiresIn }
  );
}

export function setAuthCookie(res, token, rememberMe = false) {
  const maxAgeMs = rememberMe ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const baseOpts = {
    secure: env.isProd,
    sameSite: env.COOKIE_SAMESITE || 'lax',
    maxAge: maxAgeMs,
    path: '/',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };

  res.cookie(env.COOKIE_NAME, token, { ...baseOpts, httpOnly: true });

  // Double-submit CSRF token cookie (readable by same-origin SPA, paired with X-CSRF-Token header)
  const csrfToken = crypto.randomBytes(24).toString('hex');
  res.cookie(env.CSRF_COOKIE_NAME, csrfToken, { ...baseOpts, httpOnly: false });
}

export function clearAuthCookie(res) {
  const baseOpts = {
    secure: env.isProd,
    sameSite: env.COOKIE_SAMESITE || 'lax',
    path: '/',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
  res.clearCookie(env.COOKIE_NAME, { ...baseOpts, httpOnly: true });
  res.clearCookie(env.CSRF_COOKIE_NAME, { ...baseOpts, httpOnly: false });
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  let token = req.cookies?.[env.COOKIE_NAME];
  let authSource = token ? 'cookie' : null;

  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
    authSource = 'bearer';
  }

  if (!token) {
    throw new ApiError(401, 'Authentication required. Please log in.');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw new ApiError(401, 'Invalid or expired session. Please log in again.');
  }

  const user = await User.findById(decoded.sub).lean();
  if (!user || !user.isActive) {
    throw new ApiError(401, 'User account not found or inactive.');
  }

  // Enforce session revocation via tokenVersion and passwordChangedAt
  if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw new ApiError(401, 'Session has been invalidated. Please log in again.');
  }
  if (user.passwordChangedAt && decoded.iat) {
    const changedSec = Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
    if (decoded.iat < changedSec - 1) {
      throw new ApiError(401, 'Password was recently changed. Please log in again.');
    }
  }

  // Backfill CSRF cookie for existing cookie sessions created before CSRF rollout
  if (authSource === 'cookie' && !req.cookies?.[env.CSRF_COOKIE_NAME] && req.method === 'GET') {
    const csrfToken = crypto.randomBytes(24).toString('hex');
    res.cookie(env.CSRF_COOKIE_NAME, csrfToken, {
      secure: env.isProd,
      sameSite: env.COOKIE_SAMESITE || 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
      httpOnly: false,
      ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    });
  }

  req.user = user;
  req.authSource = authSource;
  next();
});

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have permission to perform this action.'));
  }
  next();
};
