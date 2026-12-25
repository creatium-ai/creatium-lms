import { expect, it } from 'vitest';
import { scimLimits, ScimTooMany } from '../limits.js';

const setUp = () => {
  const clock = { now: 1_000_000 };
  const limits = scimLimits({ perToken: 2, refusedPerAddress: 2 }, () => clock.now);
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
  limits.refused('1.1.1.1');
  expect(waitOf(() => limits.before('1.1.1.1', undefined))).toBeUndefined();
  limits.refused('1.1.1.1');
  expect(waitOf(() => limits.before('1.1.1.1', undefined))).toBe('60');
  expect(waitOf(() => limits.before('1.1.1.1', 'never-seen'))).toBe('60');
  expect(waitOf(() => limits.before('2.2.2.2', undefined))).toBeUndefined();
  clock.now += 60_000;
  expect(waitOf(() => limits.before('1.1.1.1', undefined))).toBeUndefined();
});

it('never stops a connected directory for the wrong tokens of others behind the same proxy', () => {
  const { clock, limits } = setUp();
  limits.accepted('a');
  clock.now += 3_600_000;
  limits.refused('1.1.1.1');
  limits.refused('1.1.1.1');
  expect(waitOf(() => limits.before('1.1.1.1', 'a'))).toBeUndefined();
});
