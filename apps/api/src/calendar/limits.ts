import { ApiError } from '../errors.js';
import { networkOf } from '../http/network-of.js';
import { attemptCap, MOST_STRANGERS } from '../invites/attempts.js';

const MINUTE_MS = 60_000;
/** A calendar app asks a few times a day, and a person may have several. */
const READS = { most: 60, windowMs: 60 * MINUTE_MS };
/**
 * Only links that open nothing are counted, and generously: a calendar service asks for many
 * people from one address, and goes on asking for links that were turned off.
 */
const MISSES = { most: 300, windowMs: 15 * MINUTE_MS, keys: MOST_STRANGERS };

const slowDown = (retryAfterMs: number) =>
  new ApiError('too_many_requests', 'Too many requests. Please try again later.', undefined, {
    retryAfterMs,
  });

/** Counted by the key's digest and by network. Neither the key nor its digest is logged. */
export function calendarLimits(now?: () => number) {
  const reads = attemptCap(READS, now);
  const misses = attemptCap(MISSES, now);
  return {
    /** Asked once a link has opened nothing: people who share an address keep the links that work. */
    missed(address: string): void {
      const network = networkOf(address);
      if (!misses.take(network)) {
        throw slowDown(misses.waitMs(network));
      }
    },
    read(keyHash: string): void {
      if (!reads.take(keyHash)) {
        throw slowDown(reads.waitMs(keyHash));
      }
    },
  };
}
export type CalendarLimits = ReturnType<typeof calendarLimits>;
