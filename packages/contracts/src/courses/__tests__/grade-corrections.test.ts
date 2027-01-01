import { describe, expect, it } from 'vitest';
import { CorrectGradeBody } from '../grade-corrections.js';

const RIGHT = { score: 85, reason: ' Marked again ', seen: 0 };

describe('a correction that is sent', () => {
  it('has a whole score, or null to take the last one back, and its reason', () => {
    expect(CorrectGradeBody.parse(RIGHT)).toEqual({ ...RIGHT, reason: 'Marked again' });
    expect(CorrectGradeBody.safeParse({ ...RIGHT, score: null }).success).toBe(true);
  });

  it.each([
    ['a score above 100', { score: 101 }],
    ['a score below 0', { score: -1 }],
    ['part of a percent', { score: 84.5 }],
    ['no score at all', { score: undefined }],
    ['an empty reason', { reason: '  ' }],
    ['a reason of 201 characters', { reason: 'a'.repeat(201) }],
    ['a reason of two lines', { reason: 'One\nTwo' }],
    ['nothing of what was seen', { seen: undefined }],
  ])('is refused with %s', (_what, wrong) => {
    expect(CorrectGradeBody.safeParse({ ...RIGHT, ...wrong }).success).toBe(false);
  });
});
