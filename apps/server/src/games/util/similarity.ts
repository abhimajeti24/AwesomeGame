export type GuessResult = 'exact' | 'close' | 'miss';

const CLOSE_THRESHOLD = 0.8; // >=80% similarity counts as "close" (PRD task 3.2.2)

function normalize(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, '') // strip punctuation
    .replace(/\s+/g, ' ');
}

/** Levenshtein edit distance between two strings. */
export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  let curr = new Array<number>(n + 1);

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n]!;
}

/** Normalized similarity in [0,1]; 1 = identical after normalization. */
export function similarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(na, nb) / maxLen;
}

/** Grade a guess against the true answer. */
export function gradeGuess(answer: string, guess: string): GuessResult {
  const sim = similarity(answer, guess);
  if (sim === 1) return 'exact';
  if (sim >= CLOSE_THRESHOLD) return 'close';
  return 'miss';
}

export function pointsFor(result: GuessResult): number {
  return result === 'exact' ? 2 : result === 'close' ? 1 : 0;
}
