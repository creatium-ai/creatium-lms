import { ApiError } from '../errors.js';
import { attemptCap, MOST_STRANGERS, type AttemptLimit } from '../invites/attempts.js';
import { networkOf } from './network-of.js';

type Limit = Omit<AttemptLimit, 'keys'>;

const slowDown = (retryAfterMs: number) =>
  new ApiError('too_many_requests', 'Too many requests. Please try again later.', undefined, {
    retryAfterMs,
  });

/**
 * For an address that opens without a sign-in, because a secret key is a part of it. What is counted
 * is never logged.
 */
export function linkLimits(limits: { reads: Limit; misses: Limit }, now?: () => number) {
  const reads = attemptCap(limits.reads, now);
  const misses = attemptCap({ ...limits.misses, keys: MOST_STRANGERS }, now);
  return {
    /** Asked once a link has opened nothing: people who share an address keep the links that work. */
    missed(address: string): void {
      const network = networkOf(address);
      if (!misses.take(network)) {
        throw slowDown(misses.waitMs(network));
      }
    },
    /** Asked with a key that opens something, so there are only as many as there are links. */
    read(key: string): void {
      if (!reads.take(key)) {
        throw slowDown(reads.waitMs(key));
      }
    },
  };
}
export type LinkLimits = ReturnType<typeof linkLimits>;
