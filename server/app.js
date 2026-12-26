import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { sanitizeRequest } from './middleware/validate.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import apiRoutes from './routes/index.js';

const app = express();

// Trust Vercel proxy headers for rate limiting & secure cookies
app.set('trust proxy', 1);

// Security headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// CORS configuration (automatically allows same-origin Vercel production/preview hosts + explicit CLIENT_URL)
const allowedOrigins = (env.CLIENT_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

if (!env.isProd) {
  allowedOrigins.push('http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173');
}

app.use((req, res, next) => {
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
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
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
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
      reason: !env.MONGODB_URI ? 'MONGODB_URI_MISSING' : safeErr,
    });
  }
});

// Mount API routes
app.use('/api', apiRoutes);

// 404 & global error handler (always JSON for API routes)
app.use('/api/*', notFoundHandler);
app.use(errorHandler);

export default app;
