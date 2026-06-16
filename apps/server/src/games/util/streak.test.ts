import { describe, expect, it } from 'vitest';
import { nextStreak } from './streak.js';

const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe('nextStreak', () => {
  it('starts a streak on first activity', () => {
    const r = nextStreak({ lastActiveDate: null, currentStreakDays: 0, streakFreezeTokens: 0 }, d('2026-06-16'));
    expect(r).toMatchObject({ currentStreakDays: 1, changed: true });
  });

  it('is idempotent within the same day', () => {
    const r = nextStreak({ lastActiveDate: d('2026-06-16'), currentStreakDays: 3, streakFreezeTokens: 0 }, d('2026-06-16'));
    expect(r).toMatchObject({ currentStreakDays: 3, changed: false });
  });

  it('increments on a consecutive day', () => {
    const r = nextStreak({ lastActiveDate: d('2026-06-16'), currentStreakDays: 3, streakFreezeTokens: 0 }, d('2026-06-17'));
    expect(r.currentStreakDays).toBe(4);
  });

  it('resets when a day is missed and no freeze token', () => {
    const r = nextStreak({ lastActiveDate: d('2026-06-16'), currentStreakDays: 9, streakFreezeTokens: 0 }, d('2026-06-18'));
    expect(r.currentStreakDays).toBe(1);
  });

  it('spends a freeze token to survive one missed day', () => {
    const r = nextStreak({ lastActiveDate: d('2026-06-16'), currentStreakDays: 9, streakFreezeTokens: 1 }, d('2026-06-18'));
    expect(r).toMatchObject({ currentStreakDays: 10, streakFreezeTokens: 0 });
  });

  it('resets when the gap is too large even with a token', () => {
    const r = nextStreak({ lastActiveDate: d('2026-06-16'), currentStreakDays: 9, streakFreezeTokens: 1 }, d('2026-06-20'));
    expect(r.currentStreakDays).toBe(1);
    expect(r.streakFreezeTokens).toBe(1); // token not spent
  });
});
