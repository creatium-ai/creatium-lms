import { describe, expect, it } from 'vitest';
import type { ApiError } from '../../errors.js';
import { calendarLimits } from '../limits.js';

const MINUTE_MS = 60_000;
const HOME = '203.0.113.7';

function withClock() {
  const at = { now: 1_000_000 };
  return { limits: calendarLimits(() => at.now), pass: (ms: number) => void (at.now += ms) };
}
const times = (many: number, act: () => void): void => Array.from({ length: many }).forEach(act);
const refusalOf = (act: () => void): ApiError | undefined => {
  try {
    act();
    return undefined;
  } catch (error) {
    return error as ApiError;
  }
};

describe('how often a calendar may be read', () => {
  it('is 60 times an hour for each link, and says when to come back', () => {
    const { limits, pass } = withClock();
    times(60, () => limits.read('one'));
    pass(20 * MINUTE_MS);
    const refused = refusalOf(() => limits.read('one'));
    expect(refused).toMatchObject({ code: 'too_many_requests', retryAfterMs: 40 * MINUTE_MS });
    expect(refusalOf(() => limits.read('another'))).toBeUndefined();
    pass(40 * MINUTE_MS);
    expect(refusalOf(() => limits.read('one'))).toBeUndefined();
  });

  it('stops an address after 300 links that open nothing, for a quarter of an hour', () => {
    const { limits, pass } = withClock();
    times(300, () => limits.missed(HOME));
    pass(5 * MINUTE_MS);
    expect(refusalOf(() => limits.missed(HOME))?.retryAfterMs).toBe(10 * MINUTE_MS);
    expect(refusalOf(() => limits.missed('203.0.113.8'))).toBeUndefined();
    pass(10 * MINUTE_MS);
    expect(refusalOf(() => limits.missed(HOME))).toBeUndefined();
  });

  it('counts the addresses of one IPv6 network together, as one device has them all', () => {
    const { limits } = withClock();
    Array.from({ length: 300 }).forEach((_, n) =>
      limits.missed(`2001:db8:1:2:${n.toString(16)}::${n.toString(16)}`),
    );
    expect(refusalOf(() => limits.missed('2001:db8:1:2:ffff::1'))?.code).toBe('too_many_requests');
    expect(refusalOf(() => limits.missed('2001:db8:1:3::1'))).toBeUndefined();
  });

  it('keeps a list of addresses that does not grow without end', () => {
    const { limits } = withClock();
    times(300, () => limits.missed(HOME));
    Array.from({ length: 9_999 }).forEach((_, n) => limits.missed(`10.0.${n >> 8}.${n & 255}`));
    expect(refusalOf(() => limits.missed(HOME))).toBeDefined();
    limits.missed('10.1.0.0');
    expect(refusalOf(() => limits.missed(HOME))).toBeUndefined();
  });
});
