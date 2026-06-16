import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { Prisma, prisma } from '@linkup/db';
import { requireAuth } from '../middleware/auth.js';
import { analytics } from '../../analytics/posthog.js';

export const couplesRouter = Router();

const INVITE_TTL_MS = 24 * 60 * 60 * 1000; // 24h

// URL-safe, unambiguous code (no 0/O/1/I), 8 chars.
function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i]! % alphabet.length];
  return out;
}

async function hasActiveLink(userId: string, tx: Prisma.TransactionClient = prisma): Promise<boolean> {
  const active = await tx.coupleLink.findFirst({
    where: { status: 'active', OR: [{ userAId: userId }, { userBId: userId }] },
    select: { id: true },
  });
  return active !== null;
}

/**
 * POST /api/couples/invite
 * Generate a 24h single-use invite. Invalidates the caller's prior pending invite
 * (only one outstanding invite per user). Rejects if caller already paired.
 */
couplesRouter.post('/invite', requireAuth, async (req, res) => {
  const userId = req.auth!.userId;

  if (await hasActiveLink(userId)) {
    res.status(409).json({ error: 'already_paired' });
    return;
  }

  // Invalidate any prior pending invite from this user, then create a fresh one.
  // Retry on the (rare) unique-code collision.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateInviteCode();
    try {
      const link = await prisma.$transaction(async (tx) => {
        await tx.coupleLink.deleteMany({ where: { userAId: userId, status: 'pending' } });
        return tx.coupleLink.create({
          data: {
            userAId: userId,
            inviteCode: code,
            inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
            status: 'pending',
          },
          select: { inviteCode: true, inviteExpiresAt: true },
        });
      });
      res.json({
        inviteCode: link.inviteCode,
        expiresAt: link.inviteExpiresAt,
        acceptUrl: `${process.env.WEB_ORIGIN ?? ''}/pair/accept/${link.inviteCode}`,
      });
      return;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
      throw err;
    }
  }
  res.status(500).json({ error: 'invite_generation_failed' });
});

const acceptSchema = z.object({ inviteCode: z.string().min(1) });

/**
 * POST /api/couples/accept
 * Bind the caller as partner B. Guards (per PRD task 1.2.3, human-reviewed):
 *  - caller cannot already be in an active link
 *  - cannot accept own invite
 *  - invite must be pending + unexpired
 *  - concurrent accepts on the same code: the conditional updateMany (status=pending
 *    guard) ensures exactly one wins; the loser sees 409.
 */
couplesRouter.post('/accept', requireAuth, async (req, res) => {
  const userId = req.auth!.userId;
  const parsed = acceptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  const { inviteCode } = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      if (await hasActiveLink(userId, tx)) return { kind: 'already_paired' as const };

      const link = await tx.coupleLink.findUnique({
        where: { inviteCode },
        select: { id: true, userAId: true, status: true, inviteExpiresAt: true },
      });
      if (!link || link.status !== 'pending') return { kind: 'invalid_code' as const };
      if (link.inviteExpiresAt.getTime() < Date.now()) return { kind: 'expired' as const };
      if (link.userAId === userId) return { kind: 'self_invite' as const };

      // Conditional bind — only succeeds while still pending (race guard).
      const updated = await tx.coupleLink.updateMany({
        where: { id: link.id, status: 'pending' },
        data: { userBId: userId, status: 'active', pairedAt: new Date() },
      });
      if (updated.count !== 1) return { kind: 'race_lost' as const };

      // Initialize couple progress row.
      await tx.coupleProgress.create({ data: { coupleLinkId: link.id } });
      return { kind: 'ok' as const, coupleLinkId: link.id };
    });

    switch (result.kind) {
      case 'ok':
        analytics.pairingCompleted(result.coupleLinkId);
        res.json({ coupleLinkId: result.coupleLinkId, status: 'active' });
        return;
      case 'already_paired':
        res.status(409).json({ error: 'already_paired' });
        return;
      case 'self_invite':
        res.status(400).json({ error: 'cannot_accept_own_invite' });
        return;
      case 'expired':
        res.status(410).json({ error: 'invite_expired' });
        return;
      case 'race_lost':
        res.status(409).json({ error: 'invite_already_accepted' });
        return;
      default:
        res.status(404).json({ error: 'invalid_invite_code' });
    }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      // userBId uniqueness / progress dup under concurrency.
      res.status(409).json({ error: 'invite_already_accepted' });
      return;
    }
    throw err;
  }
});

/**
 * GET /api/couples/me
 * Current user's active couple + progress + today's streak state.
 */
couplesRouter.get('/me', requireAuth, async (req, res) => {
  const userId = req.auth!.userId;
  const link = await prisma.coupleLink.findFirst({
    where: { status: 'active', OR: [{ userAId: userId }, { userBId: userId }] },
    include: { progress: true, userA: true, userB: true },
  });
  if (!link) {
    res.status(404).json({ error: 'not_paired' });
    return;
  }
  const isUserA = link.userAId === userId;
  const partner = isUserA ? link.userB : link.userA;
  res.json({
    coupleLinkId: link.id,
    pairedAt: link.pairedAt,
    self: { id: userId, role: isUserA ? 'A' : 'B' }, // slot used by game UIs
    partner: partner ? { id: partner.id, displayName: partner.displayName } : null,
    progress: link.progress,
  });
});
