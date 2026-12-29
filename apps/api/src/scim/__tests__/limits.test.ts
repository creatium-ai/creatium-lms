import { expect, it, vi } from 'vitest';
import { counter, scimLimits, ScimTooMany } from '../limits.js';

const setUp = () => {
  const clock = { now: 1_000_000 };
  const limits = scimLimits({ perToken: 2, refused: 2 }, () => clock.now);
  return { clock, limits };
};
/** The seconds to wait, or undefined when the call goes through. */
const waitOf = (call: () => void): string | undefined => {
  try {
    call();
    return undefined;
  } catch (error) {
    expect(error).toBeInstanceOf(ScimTooMany);
    return (error as ScimTooMany).retryAfter;
  }
};

it('lets each token send its share a minute, and says how long to wait', () => {
  const { clock, limits } = setUp();
  limits.accepted('a');
  limits.accepted('a');
  clock.now += 20_500;
  expect(waitOf(() => limits.before('1.1.1.1', 'a'))).toBe('40');
  expect(
    waitOf(() => limits.accepted('a')),
    'for requests that came together',
  ).toBe('40');
  expect(
    waitOf(() => limits.accepted('b')),
    'another token',
  ).toBeUndefined();
  clock.now += 39_500;
  expect(waitOf(() => limits.before('1.1.1.1', 'a'))).toBeUndefined();
  expect(waitOf(() => limits.accepted('a'))).toBeUndefined();
});

it('stops wrong tokens from one address, and no other address', () => {
  const { clock, limits } = setUp();
  limits.refused('1.1.1.1', undefined);
  expect(waitOf(() => limits.before('1.1.1.1', undefined))).toBeUndefined();
  limits.refused('1.1.1.1', 'a');
  expect(waitOf(() => limits.before('1.1.1.1', undefined))).toBe('60');
  expect(waitOf(() => limits.refused('1.1.1.1', 'b'))).toBe('60');
  expect(waitOf(() => limits.before('2.2.2.2', undefined))).toBeUndefined();
  expect(waitOf(() => limits.refused('2.2.2.2', 'b'))).toBeUndefined();
  clock.now += 60_000;
  expect(waitOf(() => limits.before('1.1.1.1', undefined))).toBeUndefined();
});

it('stops wrong tokens for one token from many addresses, also after it has worked', () => {
  const { limits } = setUp();
  limits.accepted('a');
  limits.refused('1.1.1.1', 'a');
  limits.refused('2.2.2.2', 'a');
  expect(waitOf(() => limits.refused('3.3.3.3', 'a'))).toBe('60');
});

it('lets the right token through after any number of wrong ones, also its first time', () => {
  const { limits } = setUp();
  for (const id of ['a', 'a', undefined, undefined]) {
    waitOf(() => limits.refused('1.1.1.1', id));
  }
  expect(waitOf(() => limits.before('1.1.1.1', 'a'))).toBeUndefined();
  expect(waitOf(() => limits.accepted('a'))).toBeUndefined();
});

it('does not wait longer when the time of day is set back', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const limits = scimLimits({ refused: 1 });
  limits.refused('1.1.1.1', undefined);
  vi.setSystemTime(Date.now() - 3_600_000);
  expect(Number(waitOf(() => limits.before('1.1.1.1', undefined)))).toBeLessThanOrEqual(60);
  vi.useRealTimers();
});

it('forgets the windows that are over', () => {
  const clock = { now: 0 };
  const counts = counter(5, () => clock.now);
  counts.add('a');
  counts.add('b');
  clock.now += 60_000;
  counts.add('c');
  expect(counts.size()).toBe(1);
});

it('counts an IPv6 network once, whichever of its addresses is used', () => {
  const { limits } = setUp();
  limits.refused('2001:db8:1:2::1', undefined);
  limits.refused('2001:db8:1:2:ffff::9', 'a');
  expect(waitOf(() => limits.before('2001:db8:1:2::3', undefined))).toBe('60');
  expect(waitOf(() => limits.refused('2001:db8:1:2::4', 'b'))).toBe('60');
  expect(waitOf(() => limits.before('2001:db8:1:3::1', undefined))).toBeUndefined();
});
