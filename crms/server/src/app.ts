import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import mongoose from 'mongoose';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config } from './config.js';
import { requireAuth } from './lib/auth.js';
import { errorHandler, HttpError } from './lib/http.js';
import { auth } from './routes/auth.js';
import { students } from './routes/students.js';
import { companies } from './routes/companies.js';
import { drives } from './routes/drives.js';
import { applications, interviews, offers } from './routes/pipeline.js';
import { announcements, dashboard, notifications, reports } from './routes/insights.js';
import { admin } from './routes/admin.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      const started = Date.now();
      // Path only: never log bodies, cookies or query strings.
      const path = req.path;
      res.on('finish', () => console.log(`${req.method} ${path} ${res.statusCode} ${Date.now() - started}ms`));
      next();
    });
  }
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'upgrade-insecure-requests': config.production ? [] : null,
      },
    },
  }));
  app.use('/api', cors({ origin: config.clientOrigins, credentials: true }));
  // Cross-site request forgery guard: browsers send Origin on every state-changing request.
  app.use('/api', (req, _res, next) => {
    const origin = req.get('origin');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && !config.clientOrigins.includes(origin) && URL.parse(origin)?.host !== req.get('host')) {
      throw new HttpError(403, 'Requests from this origin are not allowed');
    }
    next();
  });
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.get('/health', (_req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok, database: ok ? 'connected' : 'disconnected', uptime: Math.round(process.uptime()) });
  });
  api.use('/auth', auth);
  api.use(requireAuth);
  api.use('/students', students);
  api.use('/companies', companies);
  api.use('/drives', drives);
  api.use('/applications', applications);
  api.use('/interviews', interviews);
  api.use('/offers', offers);
  api.use('/notifications', notifications);
  api.use('/announcements', announcements);
  api.use('/dashboard', dashboard);
  api.use('/reports', reports);
  api.use('/admin', admin);
  api.use((_req, res) => res.status(404).json({ message: 'Unknown endpoint' }));
  app.use('/api', api);

  const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (existsSync(web)) {
    app.use(express.static(web));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(web, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
