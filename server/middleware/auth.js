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
    },
    env.JWT_SECRET,
    { expiresIn }
  );
}

export function setAuthCookie(res, token, rememberMe = false) {
  const maxAgeMs = rememberMe ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const cookieOpts = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.COOKIE_SAMESITE || 'lax',
    maxAge: maxAgeMs,
    path: '/',
  };
  if (env.COOKIE_DOMAIN) {
    cookieOpts.domain = env.COOKIE_DOMAIN;
  }
  res.cookie(env.COOKIE_NAME, token, cookieOpts);
}

export function clearAuthCookie(res) {
  const cookieOpts = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.COOKIE_SAMESITE || 'lax',
    path: '/',
  };
  if (env.COOKIE_DOMAIN) {
    cookieOpts.domain = env.COOKIE_DOMAIN;
  }
  res.clearCookie(env.COOKIE_NAME, cookieOpts);
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  let token = req.cookies?.[env.COOKIE_NAME];

  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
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

  req.user = user;
  next();
});

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have permission to perform this action.'));
  }
  next();
};
