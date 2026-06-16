import { describe, expect, it } from 'vitest';
import { levelForXp, xpRequiredForLevel, xpToNextLevel } from './leveling.js';

describe('levelForXp', () => {
  it('starts at level 1 with no XP', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(50)).toBe(1);
  });

  it('reaches level 2 at 100 * 2^1.5 XP', () => {
    expect(levelForXp(xpRequiredForLevel(2))).toBe(2);
  });

  it('monotonic non-decreasing', () => {
    let prev = 1;
    for (let xp = 0; xp < 100_000; xp += 137) {
      const lvl = levelForXp(xp);
      expect(lvl).toBeGreaterThanOrEqual(prev);
      prev = lvl;
    }
  });
});

describe('xpToNextLevel', () => {
  it('is positive and reaches the next threshold', () => {
    const xp = 500;
    const remaining = xpToNextLevel(xp);
    expect(remaining).toBeGreaterThan(0);
    expect(levelForXp(xp + remaining)).toBe(levelForXp(xp) + 1);
  });
});
