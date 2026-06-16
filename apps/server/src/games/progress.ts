import { type Prisma, prisma } from '@linkup/db';
import { levelForXp } from './util/leveling.js';
import { nextStreak } from './util/streak.js';
import { analytics } from '../analytics/posthog.js';

export interface FinalizeInput {
  roomId: string;
  coupleLinkId: string;
  gameType: string;
  resultData: Prisma.InputJsonValue;
  xpAwarded: number;
}

export interface ProgressSummary {
  xpAwarded: number;
  totalXp: number;
  level: number;
  leveledUp: boolean;
  streakDays: number;
  streakIncreased: boolean;
}

function todayDateOnly(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Single completion path for every game (replaces per-module inline writes):
 * persist GameResult, mark the session completed, and update the couple's shared
 * XP / level / streak. Returns the enriched summary for the game_over payload.
 *
 * NOTE: timezone is UTC for MVP. PRD §13 wants the room's primary timezone — flagged
 * as a follow-up (would key streakDate off the couple's tz, not UTC).
 */
export async function finalizeGame(input: FinalizeInput): Promise<ProgressSummary> {
  const { roomId, coupleLinkId, gameType, resultData, xpAwarded } = input;
  const today = todayDateOnly();

  const { summary, prevStreakDays } = await prisma.$transaction(async (tx) => {
    await tx.gameResult.create({
      data: { gameSession: { connect: { id: roomId } }, resultData, xpAwarded },
    });
    await tx.gameSession.update({
      where: { id: roomId },
      data: { status: 'completed', endedAt: new Date() },
    });

    // CoupleProgress is created at pairing; fall back to create for safety.
    const progress =
      (await tx.coupleProgress.findUnique({ where: { coupleLinkId } })) ??
      (await tx.coupleProgress.create({ data: { coupleLinkId } }));

    const prevLevel = progress.level;
    const totalXp = progress.totalXp + xpAwarded;
    const level = levelForXp(totalXp);

    const streak = nextStreak(
      {
        lastActiveDate: progress.lastActiveDate,
        currentStreakDays: progress.currentStreakDays,
        streakFreezeTokens: progress.streakFreezeTokens,
      },
      today,
    );

    await tx.coupleProgress.update({
      where: { coupleLinkId },
      data: {
        totalXp,
        level,
        currentStreakDays: streak.currentStreakDays,
        streakFreezeTokens: streak.streakFreezeTokens,
        lastActiveDate: today,
      },
    });

    // Daily streak ledger row (one per couple per day).
    await tx.streak.upsert({
      where: { coupleLinkId_streakDate: { coupleLinkId, streakDate: today } },
      update: { completed: true },
      create: { coupleLinkId, streakDate: today, completed: true },
    });

    return {
      prevStreakDays: progress.currentStreakDays,
      summary: {
        xpAwarded,
        totalXp,
        level,
        leveledUp: level > prevLevel,
        streakDays: streak.currentStreakDays,
        streakIncreased: streak.changed,
      },
    };
  });

  // Analytics fire AFTER the transaction commits (never inside it).
  analytics.sessionCompleted(coupleLinkId, gameType, roomId, xpAwarded);
  if (summary.streakIncreased) {
    if (summary.streakDays > prevStreakDays) analytics.streakIncremented(coupleLinkId, summary.streakDays);
    else analytics.streakReset(coupleLinkId);
  }

  return summary;
}
