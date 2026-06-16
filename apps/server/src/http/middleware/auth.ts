import type { NextFunction, Request, Response } from 'express';
import { authenticate, type AuthContext } from '../../auth/clerk.js';

// Augment Express Request with our resolved auth context.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

/**
 * Require a valid Clerk session. Reads `Authorization: Bearer <token>`.
 * Attaches req.auth on success; 401 otherwise.
 * SECURITY: single identity gate for REST — flagged human-review per PRD §10.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.header('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : undefined;
  const ctx = await authenticate(token);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  req.auth = ctx;
  next();
}
