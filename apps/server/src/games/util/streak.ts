// Couple streak (PRD §13 / task 5.2): a streak counts consecutive calendar days with
// at least one completed couple session. Because a session is inherently two-player,
// one completed session that day means BOTH partners were active that day.
//
// Streak-freeze tokens let a couple miss exactly one day without resetting.

export interface StreakInput {
  lastActiveDate: Date | null; // last day a session completed
  currentStreakDays: number;
  streakFreezeTokens: number;
}

export interface StreakResult {
  currentStreakDays: number;
  streakFreezeTokens: number;
  changed: boolean; // false when already counted today (idempotent within a day)
}

/** Whole-day difference between two dates (date-only, UTC). b - a in days. */
function dayDiff(a: Date, b: Date): number {
  const da = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const db = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  return Math.round((db - da) / 86_400_000);
}

export function nextStreak(input: StreakInput, today: Date): StreakResult {
  const { lastActiveDate, currentStreakDays, streakFreezeTokens } = input;

  if (!lastActiveDate) {
    return { currentStreakDays: 1, streakFreezeTokens, changed: true };
  }

  const gap = dayDiff(lastActiveDate, today);

  if (gap <= 0) {
    // Already active today (or clock skew) — no change.
    return { currentStreakDays, streakFreezeTokens, changed: false };
  }
  if (gap === 1) {
    return { currentStreakDays: currentStreakDays + 1, streakFreezeTokens, changed: true };
  }
  if (gap === 2 && streakFreezeTokens > 0) {
    // Missed exactly one day, spend a freeze token to keep the streak alive.
    return {
      currentStreakDays: currentStreakDays + 1,
      streakFreezeTokens: streakFreezeTokens - 1,
      changed: true,
    };
  }
  // Gap too large (or no token) — reset.
  return { currentStreakDays: 1, streakFreezeTokens, changed: true };
}
