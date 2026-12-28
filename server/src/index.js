import app from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';

let server;

async function start() {
  await connectDB();
  server = app.listen(env.port, () => {
    console.log(`[api] Automora Atelier listening on http://localhost:${env.port} · ${env.nodeEnv}`);
  });
}

async function shutdown(signal) {
  console.log(`[api] ${signal} received — closing gracefully`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  const mongoose = await import('mongoose');
  await mongoose.default.connection.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch((error) => {
  console.error('[api] Failed to start:', error);
  process.exit(1);
});
