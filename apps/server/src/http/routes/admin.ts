import { Router, type Request, type Response } from 'express';
import { prisma } from '@linkup/db';
import { requireAdmin } from '../middleware/admin.js';

export const adminRouter = Router();

/** Confirms the caller is an admin (used by the web admin page to gate the UI). */
adminRouter.get('/me', requireAdmin, (_req: Request, res: Response) => {
  res.json({ isAdmin: true });
});

/**
 * GET /api/admin/overview
 * Headline counts + recent sessions for manual support/debugging during beta.
 */
adminRouter.get('/overview', requireAdmin, async (_req: Request, res: Response) => {
  const [users, couples, activeCouples, sessions, completed, recent] = await Promise.all([
    prisma.user.count(),
    prisma.coupleLink.count(),
    prisma.coupleLink.count({ where: { status: 'active' } }),
    prisma.gameSession.count(),
    prisma.gameSession.count({ where: { status: 'completed' } }),
    prisma.gameSession.findMany({
      orderBy: { startedAt: 'desc' },
      take: 25,
      select: {
        id: true,
        status: true,
        startedAt: true,
        endedAt: true,
        gameType: { select: { name: true } },
        coupleLinkId: true,
      },
    }),
  ]);

  res.json({
    counts: { users, couples, activeCouples, sessions, completed },
    recentSessions: recent.map((s) => ({
      id: s.id,
      gameType: s.gameType.name,
      status: s.status,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      coupleLinkId: s.coupleLinkId,
    })),
  });
});

/**
 * GET /api/admin/couples
 * Couple list with signup/pairing dates and progress (no PII beyond display names).
 */
adminRouter.get('/couples', requireAdmin, async (_req: Request, res: Response) => {
  const couples = await prisma.coupleLink.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      status: true,
      createdAt: true,
      pairedAt: true,
      userA: { select: { displayName: true } },
      userB: { select: { displayName: true } },
      progress: { select: { level: true, totalXp: true, currentStreakDays: true } },
    },
  });
  res.json({ couples });
});
