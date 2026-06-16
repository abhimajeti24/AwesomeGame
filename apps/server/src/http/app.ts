import cors from 'cors';
import express, { type Express } from 'express';
import { env } from '../env.js';
import { usersRouter } from './routes/users.js';
import { couplesRouter } from './routes/couples.js';

export function createApp(): Express {
  const app = express();
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ ok: true, ts: Date.now() });
  });

  app.use('/api/users', usersRouter);
  app.use('/api/couples', couplesRouter);

  // TODO(steps 6-7): /api/sessions, /api/progress, /api/missions

  return app;
}
