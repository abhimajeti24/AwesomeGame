import cors from 'cors';
import express, { type Express } from 'express';
import { env } from '../env.js';
import { usersRouter } from './routes/users.js';
import { couplesRouter } from './routes/couples.js';
import { sessionsRouter } from './routes/sessions.js';
import { gameTypesRouter } from './routes/gameTypes.js';
import { progressRouter } from './routes/progress.js';
import { adminRouter } from './routes/admin.js';

export function createApp(): Express {
  const app = express();
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ ok: true, ts: Date.now() });
  });

  app.use('/api/users', usersRouter);
  app.use('/api/couples', couplesRouter);
  app.use('/api/sessions', sessionsRouter);
  app.use('/api/game-types', gameTypesRouter);
  app.use('/api/progress', progressRouter);
  app.use('/api/admin', adminRouter);

  return app;
}
