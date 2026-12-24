import { ApiError } from '../errors.js';
import { attemptCap } from '../invites/attempts.js';

const WINDOW_MS = 15 * 60_000;

/** What every route for the new LMS has in common. It has no account, so the key is its sign-in. */
export const fromNewLms = {
  method: 'post',
  access: 'public',
  cacheControl: 'no-store',
  errors: ['not_found', 'too_many_requests', 'company_closed'],
} as const;

export const noMove = () => new ApiError('not_found', 'This move has ended. Start it again.');

export type SlowDown = (address: string) => void;

/** So many requests from one address in a quarter of an hour, and then none until it is over. */
export function limitTries(most: number): SlowDown {
  const tries = attemptCap({ most, windowMs: WINDOW_MS });
  return (address) => {
    if (!tries.take(address)) {
      throw new ApiError('too_many_requests', 'Too many tries. Wait a few minutes.');
    }
  };
}
