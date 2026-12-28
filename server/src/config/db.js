import mongoose from 'mongoose';
import { env } from './env.js';

export let supportsTransactions = false;
export let branchMode = 'single';

export async function connectDB() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongoUri, {
    autoIndex: !env.isProduction,
    serverSelectionTimeoutMS: 8000,
  });

  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    supportsTransactions = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    supportsTransactions = false;
  }

  if (!supportsTransactions) {
    const message =
      'MongoDB is running as a standalone server. A replica set is required for atomic invoices, returns and payments.';
    if (env.isProduction) {
      await mongoose.disconnect();
      throw new Error(`[db] Refusing to start in production — ${message}`);
    }
    console.warn(`[db] WARNING — ${message} This is only permitted for local development.`);
  }

  console.log(
    `[db] MongoDB connected — ${mongoose.connection.host}/${mongoose.connection.name} · transactions=${
      supportsTransactions ? 'enabled' : 'local fallback'
    }`,
  );
  return mongoose.connection;
}
