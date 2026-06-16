import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@linkup/db';
import { requireAuth } from '../middleware/auth.js';
import { userRoom, type IO } from '../../socket/index.js';
import { analytics } from '../../analytics/posthog.js';

export const sessionsRouter = Router();

const createSchema = z.object({ gameTypeId: z.string().min(1) });

/**
 * POST /api/sessions
 * Create a GameSession (room) for the caller's couple and notify the partner in
 * real time via `game_invite`. Caller must be paired.
 */
sessionsRouter.post('/', requireAuth, async (req, res) => {
  const { userId, coupleLinkId } = req.auth!;
  if (!coupleLinkId) {
    res.status(400).json({ error: 'not_paired' });
    return;
  }
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }

  const gameType = await prisma.gameType.findUnique({
    where: { id: parsed.data.gameTypeId },
    select: { id: true, name: true },
  });
  if (!gameType) {
    res.status(404).json({ error: 'unknown_game_type' });
    return;
  }

  const session = await prisma.gameSession.create({
    data: { coupleLinkId, gameTypeId: gameType.id, status: 'waiting' },
    select: { id: true, coupleLink: { select: { userAId: true, userBId: true } } },
  });

  // Notify the partner's connected sockets.
  const { userAId, userBId } = session.coupleLink;
  const partnerId = userAId === userId ? userBId : userAId;
  if (partnerId) {
    const io = req.app.get('io') as IO;
    io.to(userRoom(partnerId)).emit('game_invite', {
      roomId: session.id,
      gameType: gameType.name as never,
      fromUserId: userId,
    });
  }

  analytics.sessionCreated(coupleLinkId, gameType.name, session.id);
  res.json({ roomId: session.id, gameType: gameType.name });
});

/**
 * GET /api/sessions/:id
 * Session status/details — only for a member of the owning couple.
 */
sessionsRouter.get('/:id', requireAuth, async (req, res) => {
  const { coupleLinkId } = req.auth!;
  const session = await prisma.gameSession.findUnique({
    where: { id: req.params.id },
    select: { id: true, coupleLinkId: true, gameTypeId: true, status: true, startedAt: true },
  });
  if (!session || session.coupleLinkId !== coupleLinkId) {
    res.status(404).json({ error: 'session_not_found' });
    return;
  }
  res.json({ session });
});
