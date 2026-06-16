import { Router } from 'express';
import { prisma } from '@linkup/db';
import { requireAuth } from '../middleware/auth.js';
import { levelForXp, xpRequiredForLevel, xpToNextLevel } from '../../games/util/leveling.js';

export const progressRouter = Router();

/**
 * GET /api/progress/me
 * Couple XP, level, streak + level-progress for a progress bar.
 */
progressRouter.get('/me', requireAuth, async (req, res) => {
  const { coupleLinkId } = req.auth!;
  if (!coupleLinkId) {
    res.status(400).json({ error: 'not_paired' });
    return;
  }
  const progress = await prisma.coupleProgress.findUnique({ where: { coupleLinkId } });
  const totalXp = progress?.totalXp ?? 0;
  const level = progress?.level ?? levelForXp(totalXp);

  res.json({
    totalXp,
    level,
    currentStreakDays: progress?.currentStreakDays ?? 0,
    streakFreezeTokens: progress?.streakFreezeTokens ?? 0,
    levelFloorXp: xpRequiredForLevel(level),
    nextLevelXp: xpRequiredForLevel(level + 1),
    xpToNextLevel: xpToNextLevel(totalXp),
  });
});
