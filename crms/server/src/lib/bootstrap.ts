import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { User } from '../models.js';

/** Creates the first administrator on an empty deployment. Does nothing once any admin exists. */
export async function ensureAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  if (await User.exists({ role: 'admin' })) return;
  if (config.adminPassword.length < 12) {
    console.warn('ADMIN_PASSWORD must be at least 12 characters; no administrator was created');
    return;
  }
  await User.create({ name: 'Administrator', email: config.adminEmail, role: 'admin', passwordHash: await bcrypt.hash(config.adminPassword, 11) });
  console.log('Created the first administrator from ADMIN_EMAIL');
}
