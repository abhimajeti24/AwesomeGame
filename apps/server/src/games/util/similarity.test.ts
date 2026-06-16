import { describe, expect, it } from 'vitest';
import { gradeGuess, pointsFor, similarity } from './similarity.js';

describe('similarity', () => {
  it('is 1 for identical (after normalization)', () => {
    expect(similarity('Pizza', '  pizza! ')).toBe(1);
  });

  it('drops with edits', () => {
    expect(similarity('coffee', 'tea')).toBeLessThan(0.5);
  });
});

describe('gradeGuess', () => {
  it('exact match ignores case/punctuation', () => {
    expect(gradeGuess('Star Wars', 'star wars!')).toBe('exact');
  });

  it('near-miss spelling counts as close', () => {
    expect(gradeGuess('chocolate', 'chocolat')).toBe('close');
  });

  it('unrelated answer misses', () => {
    expect(gradeGuess('the beach', 'mountains')).toBe('miss');
  });
});

describe('pointsFor', () => {
  it('scores exact=2, close=1, miss=0', () => {
    expect(pointsFor('exact')).toBe(2);
    expect(pointsFor('close')).toBe(1);
    expect(pointsFor('miss')).toBe(0);
  });
});
