import dotenv from 'dotenv';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  isProd,
  PORT: Number(process.env.PORT) || 5000,
  MONGODB_URI: (process.env.MONGODB_URI || '').trim().replace(/^["']|["']$/g, ''),
  JWT_SECRET: process.env.JWT_SECRET || (isProd ? '' : 'dev-only-shivshakti-secret-change-in-production'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  JWT_REMEMBER_EXPIRES_IN: process.env.JWT_REMEMBER_EXPIRES_IN || '7d',
  CLIENT_URL: process.env.CLIENT_URL || '',
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN || '',
  COOKIE_SAMESITE: process.env.COOKIE_SAMESITE || (isProd ? 'lax' : 'lax'),
  COOKIE_NAME: 'sse_token',
  CSRF_COOKIE_NAME: 'sse_csrf',
  SETUP_SECRET: (process.env.SETUP_SECRET || '').trim(),
};

export function validateEnv() {
  const warnings = [];
  if (!env.MONGODB_URI) {
    warnings.push('MONGODB_URI is not configured. Database operations will fail until set.');
  }
  if (env.isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
    warnings.push('JWT_SECRET must be set to a strong secret (at least 32 characters) in production.');
  }
  return warnings;
}
