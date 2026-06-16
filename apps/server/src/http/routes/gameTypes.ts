import { Router } from 'express';
import { prisma } from '@linkup/db';
import { requireAuth } from '../middleware/auth.js';

export const gameTypesRouter = Router();

/**
 * GET /api/game-types
 * Catalog of playable games. All unlocked while payments are deferred
 * (isPremium is returned for forward-compat but never gates access yet).
 */
gameTypesRouter.get('/', requireAuth, async (_req, res) => {
  const games = await prisma.gameType.findMany({
    select: { id: true, name: true, category: true, isPremium: true },
    orderBy: { name: 'asc' },
  });
  res.json({ games });
});
