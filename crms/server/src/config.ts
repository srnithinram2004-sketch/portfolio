import 'dotenv/config';
import { randomBytes } from 'node:crypto';

const production = process.env.NODE_ENV === 'production';
if (production && !process.env.MONGODB_URI) throw new Error('MONGODB_URI is required in production');
if (production && (process.env.JWT_SECRET?.length ?? 0) < 32) {
  throw new Error('JWT_SECRET (32+ characters) is required in production');
}

export const config = {
  production,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/crms',
  // Without a configured secret (development) sessions end when the server restarts.
  jwtSecret: process.env.JWT_SECRET || randomBytes(48).toString('hex'),
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  smtpUrl: process.env.SMTP_URL || '',
  mailFrom: process.env.MAIL_FROM || 'placements@example.edu',
  // Browser origins allowed to call the API, comma separated (the deployed frontend).
  clientOrigins: (process.env.CLIENT_ORIGIN || process.env.APP_URL || 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
  // 'strict' when the frontend reaches the API on its own origin (dev proxy or Vercel rewrite); 'none' for direct cross-site calls.
  cookieSameSite: (process.env.COOKIE_SAMESITE === 'none' ? 'none' : 'strict') as 'none' | 'strict',
  trustProxy: Number(process.env.TRUST_PROXY ?? (production ? 1 : 0)),
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  maxResumeBytes: 5 * 1024 * 1024,
};
