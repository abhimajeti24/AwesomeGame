import { verifyToken } from '@clerk/backend';
import { prisma } from '@linkup/db';
import { env } from '../env.js';

export interface AuthContext {
  userId: string; // our User.id (not Clerk id)
  coupleLinkId: string | null;
}

export interface ClerkIdentity {
  clerkUserId: string;
}

/**
 * Verify a Clerk session token to its Clerk user id only — no local-user lookup.
 * Used by the profile-creation endpoint, which runs BEFORE a local User row exists.
 *
 * SECURITY: single token-verification gate. Flagged human-review per PRD §10.
 */
export async function verifyClerk(token: string | undefined): Promise<ClerkIdentity | null> {
  if (!token) return null;

  if (!env.CLERK_SECRET_KEY) {
    // Dev fallback only when Clerk is unconfigured. NEVER in production.
    if (env.NODE_ENV === 'production') return null;
    return { clerkUserId: token }; // treat token as a raw clerk/user id in dev
  }

  try {
    const claims = await verifyToken(token, { secretKey: env.CLERK_SECRET_KEY });
    if (!claims.sub) return null;
    return { clerkUserId: claims.sub };
  } catch {
    return null;
  }
}

/**
 * Verify token AND resolve it to our app user + active couple.
 * Returns null if the token is invalid OR no local User exists yet.
 */
export async function authenticate(token: string | undefined): Promise<AuthContext | null> {
  const identity = await verifyClerk(token);
  if (!identity) return null;

  const user = await prisma.user.findUnique({
    where: { authProviderId: identity.clerkUserId },
    select: {
      id: true,
      couplesAsA: { where: { status: 'active' }, select: { id: true } },
      couplesAsB: { where: { status: 'active' }, select: { id: true } },
    },
  });
  if (!user) return null;

  const link = user.couplesAsA[0] ?? user.couplesAsB[0] ?? null;
  return { userId: user.id, coupleLinkId: link?.id ?? null };
}
