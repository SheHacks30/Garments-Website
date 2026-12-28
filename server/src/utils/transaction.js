import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';

/**
 * Production MongoDB deployments should run as replica sets, which gives true
 * multi-collection atomicity. The local development service may be standalone;
 * in that case we still run the same unit-of-work without a session.
 */
export async function withTransaction(work) {
  if (!supportsTransactions) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await work(session);
      },
      { readPreference: 'primary' },
    );
    return result;
  } finally {
    await session.endSession();
  }
}
