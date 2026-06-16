import { PostHog } from 'posthog-node';
import { env } from '../env.js';

// PRIVACY (PRD §19): only metadata is ever sent — ids, gameType, numeric scores,
// counts, durations. NEVER intimate content (answers, guesses, quiz text, prompts).
// The typed helpers below are the only sanctioned event surface.

const client = env.POSTHOG_KEY
  ? new PostHog(env.POSTHOG_KEY, { host: env.POSTHOG_HOST, flushAt: 1, flushInterval: 0 })
  : null;

type Props = Record<string, string | number | boolean | null>;

function capture(distinctId: string, event: string, properties: Props): void {
  if (!client) return; // analytics disabled when unconfigured (dev / tests)
  client.capture({ distinctId, event, properties });
}

// distinct_id is the couple (the product's true-north entity, PRD §18).
export const analytics = {
  pairingCompleted(coupleLinkId: string): void {
    capture(coupleLinkId, 'pairing_completed', { coupleLinkId });
  },
  sessionCreated(coupleLinkId: string, gameType: string, sessionId: string): void {
    capture(coupleLinkId, 'session_created', { coupleLinkId, gameType, sessionId });
  },
  sessionStarted(coupleLinkId: string, gameType: string, sessionId: string): void {
    capture(coupleLinkId, 'session_started', { coupleLinkId, gameType, sessionId });
  },
  sessionCompleted(
    coupleLinkId: string,
    gameType: string,
    sessionId: string,
    xpAwarded: number,
  ): void {
    capture(coupleLinkId, 'session_completed', { coupleLinkId, gameType, sessionId, xpAwarded });
  },
  streakIncremented(coupleLinkId: string, streakDays: number): void {
    capture(coupleLinkId, 'streak_incremented', { coupleLinkId, streakDays });
  },
  streakReset(coupleLinkId: string): void {
    capture(coupleLinkId, 'streak_reset', { coupleLinkId });
  },
};

export async function shutdownAnalytics(): Promise<void> {
  await client?.shutdown();
}
