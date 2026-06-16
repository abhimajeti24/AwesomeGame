// Couple level curve (PRD §13): XP required to reach level L = 100 * L^1.5.
// Inverting: level = floor((xp/100)^(2/3)), clamped to a minimum of 1.
// Early levels come fast (retention hook), later levels are long-term aspiration.

export function xpRequiredForLevel(level: number): number {
  return Math.round(100 * Math.pow(level, 1.5));
}

export function levelForXp(totalXp: number): number {
  if (totalXp <= 0) return 1;
  return Math.max(1, Math.floor(Math.pow(totalXp / 100, 2 / 3)));
}

/** XP remaining until the next level (for progress bars). */
export function xpToNextLevel(totalXp: number): number {
  const next = levelForXp(totalXp) + 1;
  return Math.max(0, xpRequiredForLevel(next) - totalXp);
}
