import { expect, it } from 'vitest';
import { assessmentLevel } from '../assessment-levels.js';

const graded = { gradingProgress: 'FullyGraded', scoreGiven: 1, scoreMaximum: 1 };

it.each([
  [0, 1],
  [0.399999, 1],
  [0.4, 2],
  [0.599999, 2],
  [0.6, 3],
  [0.749999, 3],
  [0.75, 4],
  [0.899999, 4],
  [0.9, 5],
  [1, 5],
  [1.1, 5],
])('maps %s to level %s', (scoreGiven, expected) => {
  expect(assessmentLevel({ ...graded, scoreGiven })).toBe(expected);
});

it.each([
  [0.6, 2],
  [0.9, 3],
  [1.125, 4],
  [1.35, 5],
])('maps %s out of 1.5 to the start of level %s', (scoreGiven, level) => {
  const grade = { ...graded, scoreMaximum: 1.5 };
  expect(assessmentLevel({ ...grade, scoreGiven })).toBe(level);
  expect(assessmentLevel({ ...grade, scoreGiven: scoreGiven - 0.000001 })).toBe(level - 1);
});

it.each([
  { scoreGiven: null },
  { scoreMaximum: null },
  { scoreMaximum: 0 },
  { scoreMaximum: -1 },
  { gradingProgress: 'PendingManual' },
])('has no level for %o', (change) => {
  expect(assessmentLevel({ ...graded, ...change })).toBeNull();
});
