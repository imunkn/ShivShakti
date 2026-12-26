// Local development server ONLY — never imported by Vercel serverless runtime
import app from './app.js';
import { env, validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';

const warnings = validateEnv();
warnings.forEach((w) => console.warn(`[ENV WARNING] ${w}`));

async function start() {
  if (env.MONGODB_URI) {
    try {
      await connectDB();
      console.log('MongoDB Atlas connected successfully.');
    } catch (err) {
      console.error('MongoDB connection warning:', err.message);
    }
  }
  app.listen(env.PORT, () => {
    console.log(`SHIVSHAKTI ENTERPRISE API running locally at http://localhost:${env.PORT}`);
  });
}

start();
