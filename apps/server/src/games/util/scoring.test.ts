import { describe, expect, it } from 'vitest';
import { quizPoints, speedBonus } from './scoring.js';

describe('speedBonus', () => {
  it('full bonus for instant correct answer', () => {
    expect(speedBonus(0, 15_000, true)).toBe(5);
  });

  it('half bonus near the midpoint', () => {
    expect(speedBonus(7_500, 15_000, true)).toBe(3); // round(5*0.5)=round(2.5)=3
  });

  it('zero bonus at/after the limit', () => {
    expect(speedBonus(15_000, 15_000, true)).toBe(0);
    expect(speedBonus(20_000, 15_000, true)).toBe(0);
  });

  it('zero bonus when wrong regardless of speed', () => {
    expect(speedBonus(0, 15_000, false)).toBe(0);
  });
});

describe('quizPoints', () => {
  it('base + bonus when correct', () => {
    expect(quizPoints(true, 5)).toBe(15);
  });

  it('zero when wrong', () => {
    expect(quizPoints(false, 5)).toBe(0);
  });
});
