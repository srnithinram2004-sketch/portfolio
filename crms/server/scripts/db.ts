// Runs a real local MongoDB for development when none is installed.
// The binary is downloaded from mongodb.org on first use; data persists in server/.data.
import { mkdirSync } from 'node:fs';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

mkdirSync('.data', { recursive: true });
const server = await MongoMemoryServer.create({ instance: { port: 27017, dbPath: '.data', storageEngine: 'wiredTiger' } });
console.log(`MongoDB running at ${server.getUri()} (Ctrl+C to stop)`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => { await server.stop({ doCleanup: false }); process.exit(0); });
}
