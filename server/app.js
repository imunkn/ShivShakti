import crypto from 'crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { sanitizeRequest } from './middleware/validate.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { invalidateDashboardCache } from './controllers/dashboardController.js';
import apiRoutes from './routes/index.js';

const app = express();

// Trust Vercel proxy headers for rate limiting & secure cookies
app.set('trust proxy', 1);

// Allowed CORS origins
const allowedOrigins = (env.CLIENT_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

if (!env.isProd) {
  allowedOrigins.push('http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173');
}

// Security headers via Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: env.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", ...allowedOrigins],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
      },
    },
  })
);

// CORS configuration (automatically allows same-origin Vercel production/preview hosts + explicit CLIENT_URL)
app.use((req, res, next) => {
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const sameOriginHttps = host ? `https://${host}` : '';
  const sameOriginHttp = host ? `http://${host}` : '';

  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/$/, '');
      if (
        normalized === sameOriginHttps ||
        normalized === sameOriginHttp ||
        allowedOrigins.includes(normalized) ||
        !env.isProd
      ) {
        return callback(null, true);
      }
      const err = new Error(`Origin ${origin} not allowed by CORS policy.`);
      err.statusCode = 403;
      err.isOperational = true;
      return callback(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token'],
  })(req, res, next);
});

// Body & cookie parsers
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());

// NoSQL operator sanitizer
app.use(sanitizeRequest);

// Rate limiting on API routes
app.use('/api', apiLimiter);

// Double-submit CSRF protection for cookie-authenticated state-changing requests
const CSRF_EXEMPT_PATHS = new Set([
  '/auth/login',
  '/auth/setup',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/logout',
]);

app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || CSRF_EXEMPT_PATHS.has(req.path)) {
    return next();
  }

  const hasAuthCookie = Boolean(req.cookies?.[env.COOKIE_NAME]);
  if (!hasAuthCookie) {
    // Non-cookie Authorization: Bearer clients are not vulnerable to ambient cookie CSRF
    return next();
  }

  const cookieCsrf = String(req.cookies?.[env.CSRF_COOKIE_NAME] || '');
  const headerCsrf = String(req.headers['x-csrf-token'] || '');
  if (
    !cookieCsrf ||
    !headerCsrf ||
    cookieCsrf.length !== headerCsrf.length ||
    !crypto.timingSafeEqual(Buffer.from(cookieCsrf), Buffer.from(headerCsrf))
  ) {
    return res.status(403).json({
      success: false,
      message: 'Invalid or missing CSRF token. Please refresh and try again.',
    });
  }
  return next();
});

// Invalidate dashboard read cache after any mutating API call
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.on('finish', () => {
      if (res.statusCode < 400) invalidateDashboardCache();
    });
  }
  next();
});

// Ensure MongoDB Atlas connection is active before handling API routes (except /api/health)
app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();
  try {
    await connectDB();
    next();
  } catch (err) {
    const safeErr = String(err?.message || 'Connection failed').replace(/mongodb(\+srv)?:\/\/[^@]+@/gi, 'mongodb$1://***@');
    res.status(503).json({
      success: false,
      message: 'Database connection unavailable. Please verify MONGODB_URI configuration.',
      ...(env.isProd ? {} : { reason: !env.MONGODB_URI ? 'MONGODB_URI_MISSING' : safeErr }),
    });
  }
});

// Mount API routes
app.use('/api', apiRoutes);

// 404 & global error handler (always JSON for API routes)
app.use('/api/*', notFoundHandler);
app.use(errorHandler);

export default app;
