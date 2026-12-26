import mongoose from 'mongoose';
import { env } from './env.js';

// Cache Mongoose connection on globalThis to reuse across Vercel serverless invocations
const globalCache = globalThis.__shivshaktiMongoose || {
  conn: null,
  promise: null,
};

globalThis.__shivshaktiMongoose = globalCache;

mongoose.set('strictQuery', true);

export async function connectDB() {
  if (globalCache.conn && mongoose.connection.readyState === 1) {
    return globalCache.conn;
  }

  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI environment variable is missing.');
  }

  if (!globalCache.promise) {
    const opts = {
      bufferCommands: false,
      maxPoolSize: 10,
      minPoolSize: 1,
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 45000,
    };

    globalCache.promise = mongoose.connect(env.MONGODB_URI, opts).then((m) => m);
  }

  try {
    globalCache.conn = await globalCache.promise;
  } catch (err) {
    globalCache.promise = null;
    globalCache.conn = null;
    throw err;
  }

  return globalCache.conn;
}

export function getDBStatus() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    state: states[mongoose.connection.readyState] || 'unknown',
    readyState: mongoose.connection.readyState,
    configured: Boolean(env.MONGODB_URI),
  };
}

/**
 * Serverless-safe optional transaction wrapper.
 * Uses MongoDB multi-document transactions when supported (Atlas / Replica Set),
 * and gracefully executes without a session on standalone deployments.
 */
export async function withOptionalTransaction(workFn) {
  let session = null;
  let useTransaction = false;

  try {
    const topologyType = mongoose.connection?.client?.topology?.description?.type;
    const isReplicaSetOrSharded =
      topologyType === 'ReplicaSetWithPrimary' || topologyType === 'Sharded';

    if (isReplicaSetOrSharded) {
      session = await mongoose.startSession();
      session.startTransaction();
      useTransaction = true;
    }
  } catch {
    if (session) {
      try {
        await session.endSession();
      } catch {
        // ignore cleanup errors
      }
    }
    session = null;
    useTransaction = false;
  }

  if (!useTransaction) {
    return workFn(null);
  }

  try {
    const result = await workFn(session);
    await session.commitTransaction();
    return result;
  } catch (err) {
    try {
      await session.abortTransaction();
    } catch {
      // ignore abort error
    }
    // If server returned "Transaction numbers are only allowed on a replica set member", retry without session
    if (err?.code === 20 || /replica set|Transaction numbers/i.test(err?.message || '')) {
      return workFn(null);
    }
    throw err;
  } finally {
    try {
      await session.endSession();
    } catch {
      // ignore cleanup errors
    }
  }
}
