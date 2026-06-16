import type { NextFunction, Request, Response } from 'express';
import { prisma } from '@linkup/db';
import { env } from '../../env.js';
import { requireAuth } from './auth.js';

function adminEmails(): Set<string> {
  return new Set(
    env.ADMIN_EMAILS.split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Gate for /api/admin/*. requireAuth establishes identity, then the user's email
 * must be in ADMIN_EMAILS. Internal-only tool — flagged human-review (role check).
 */
export const requireAdmin = [
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const allow = adminEmails();
    if (allow.size === 0) {
      res.status(403).json({ error: 'admin_disabled' });
      return;
    }
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: { email: true },
    });
    if (!user || !allow.has(user.email.toLowerCase())) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    next();
  },
];
