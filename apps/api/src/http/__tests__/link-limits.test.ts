import { expect, it } from 'vitest';
import { type ApiError } from '../../errors.js';
import { linkLimits } from '../link-limits.js';

const WINDOW_MS = 60_000;
const LIMITS = {
  reads: { most: 2, windowMs: WINDOW_MS },
  misses: { most: 1, windowMs: WINDOW_MS },
};

function refusalOf(act: () => void): Partial<ApiError> | undefined {
  try {
    act();
    return undefined;
  } catch (error) {
    return error as ApiError;
  }
}

it('counts the reads of each link by itself, and says when to come back', () => {
  let now = 1000;
  const limits = linkLimits(LIMITS, () => now);
  limits.read('one');
  limits.read('one');
  limits.read('another');
  expect(refusalOf(() => limits.read('one'))).toMatchObject({
    code: 'too_many_requests',
    retryAfterMs: WINDOW_MS,
  });
  now += WINDOW_MS;
  expect(refusalOf(() => limits.read('one'))).toBeUndefined();
});

it('counts links that open nothing by network, and leaves those that do alone', () => {
  const limits = linkLimits(LIMITS);
  limits.missed('2001:db8:1:2::1');
  expect(refusalOf(() => limits.missed('2001:db8:1:2::ff'))).toMatchObject({
    code: 'too_many_requests',
  });
  expect(refusalOf(() => limits.missed('203.0.113.7'))).toBeUndefined();
  expect(refusalOf(() => limits.read('one'))).toBeUndefined();
});
