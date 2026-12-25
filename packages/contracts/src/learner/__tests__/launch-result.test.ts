import { describe, expect, it } from 'vitest';
import { LaunchResultBody, SignedResultBody, SignedResultClaims } from '../launch-result.js';

const accepts = (body: unknown) => LaunchResultBody.safeParse(body).success;

describe('LaunchResultBody', () => {
  it.each([{}, { score: 0 }, { score: 0.82 }, { score: 1 }])('takes %o', (body) => {
    expect(accepts(body)).toBe(true);
  });

  it.each([{ score: 82 }, { score: -0.1 }, { score: '1' }, { score: null }, { userId: 'x' }])(
    'refuses %o',
    (body) => {
      expect(accepts(body)).toBe(false);
    },
  );
});

describe('a signed result', () => {
  it('is one text of a bounded length, and nothing else', () => {
    const fits = (body: unknown) => SignedResultBody.safeParse(body).success;
    expect(fits({ result: 'a.b.c' })).toBe(true);
    expect(fits({ result: 'a'.repeat(8193) })).toBe(false);
    expect(fits({ result: 'a.b.c', score: 1 })).toBe(false);
  });

  it('holds a score from 0 to 1, or none', () => {
    const fits = (score?: unknown) => SignedResultClaims.safeParse({ tgt: 'a', score }).success;
    expect([0, 0.5, 1, null, undefined].map(fits)).toEqual([true, true, true, true, true]);
    expect([1.1, -1, '1'].map(fits)).toEqual([false, false, false]);
  });
});
