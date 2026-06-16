import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@linkup/db';
import { verifyClerk } from '../../auth/clerk.js';

export const usersRouter = Router();

const profileSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1).max(50),
  dateOfBirth: z.coerce.date(),
});

/**
 * POST /api/users/profile
 * Create/update the local User from onboarding. Runs right after Clerk signup,
 * so it verifies the Clerk token directly (no pre-existing local User required)
 * and keys the row on the Clerk user id (authProviderId).
 */
usersRouter.post('/profile', async (req, res) => {
  const token = (req.header('authorization') ?? '').replace(/^Bearer /, '') || undefined;
  const identity = await verifyClerk(token);
  if (!identity) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body', details: parsed.error.flatten() });
    return;
  }
  const { email, displayName, dateOfBirth } = parsed.data;

  const user = await prisma.user.upsert({
    where: { authProviderId: identity.clerkUserId },
    update: { displayName, dateOfBirth },
    create: { authProviderId: identity.clerkUserId, email, displayName, dateOfBirth },
    select: { id: true, displayName: true },
  });

  res.json({ user });
});
