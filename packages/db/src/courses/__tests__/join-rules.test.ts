import { describe, expect, it } from 'vitest';
import { wayIn } from '../join-rules.js';

describe('what somebody who wants a course can do', () => {
  it.each([
    ['join a course without rules', false, null, 9_000, 'join'],
    ['join while there are places', false, 3, 2, 'join'],
    ['wait when the last place is taken', false, 3, 3, 'waitlist'],
    ['wait when more have it than there are places', false, 3, 5, 'waitlist'],
    ['ask first', true, null, 0, 'ask'],
    ['ask first even when it is full', true, 3, 3, 'ask'],
  ] as const)('is to %s', (_what, askFirst, places, taken, way) => {
    expect(wayIn({ askFirst, places }, taken)).toBe(way);
  });
});
