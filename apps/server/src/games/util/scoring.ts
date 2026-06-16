export const QUIZ_BASE_POINTS = 10;
export const QUIZ_MAX_SPEED_BONUS = 5;

/**
 * Linear speed bonus 0..QUIZ_MAX_SPEED_BONUS based on server-recorded response time.
 * Fast answers earn more; answering at/after the limit earns 0. Wrong answers get 0.
 * `elapsedMs` MUST be computed from server timestamps (never client-reported) per §11.
 */
export function speedBonus(elapsedMs: number, limitMs: number, correct: boolean): number {
  if (!correct || elapsedMs >= limitMs || limitMs <= 0) return 0;
  const fraction = Math.max(0, 1 - elapsedMs / limitMs);
  return Math.round(QUIZ_MAX_SPEED_BONUS * fraction);
}

export function quizPoints(correct: boolean, bonus: number): number {
  return correct ? QUIZ_BASE_POINTS + bonus : 0;
}
