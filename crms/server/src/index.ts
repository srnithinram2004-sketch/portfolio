import mongoose from 'mongoose';
import { config } from './config.js';
import { createApp } from './app.js';
import { ensureAdmin } from './lib/bootstrap.js';

try {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });
} catch (err) {
  console.error(`Could not connect to MongoDB at ${config.mongoUri.replace(/\/\/.*@/, '//***@')}: ${(err as Error).message}`);
  process.exit(1);
}
mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
mongoose.connection.on('reconnected', () => console.log('MongoDB reconnected'));
await ensureAdmin();

const server = createApp().listen(config.port, () => console.log(`CRMS API listening on port ${config.port}`));

// Hosts send SIGTERM on every redeploy; finish in-flight requests first.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close(async () => { await mongoose.disconnect(); process.exit(0); });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
