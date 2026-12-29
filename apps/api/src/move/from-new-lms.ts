import { type MoveKey, type NotSent } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { networkOf } from '../http/network-of.js';
import { attemptCap, MOST_STRANGERS } from '../invites/attempts.js';
import { hashOf } from '../invites/link.js';
import { movePauseHours } from './settings.js';

const WINDOW_MS = 15 * 60_000;

/** What every route for the new LMS has in common. It has no account, so the key is its sign-in. */
export const fromNewLms = {
  method: 'post',
  access: 'public',
  cacheControl: 'no-store',
  errors: ['not_found', 'too_many_requests', 'company_closed'],
} as const;

/** The key a new LMS sent, as it is stored, with how long it works. */
export const keyOf = ({ key }: { key: string }): MoveKey => ({
  keyHash: hashOf(key),
  pauseHours: movePauseHours(process.env),
});

export const noMove = () => new ApiError('not_found', 'This move has ended. Start it again.');

/** What the old LMS answers, or the words for why it does not. */
export function sentOr<Sent>(sent: Sent | NotSent): Sent {
  if (sent === 'unknown') {
    throw noMove();
  }
  if (sent === 'not_paused') {
    throw new ApiError('conflict', 'Pause the old LMS first, so nothing changes during the copy.');
  }
  return sent as Sent;
}

export type SlowDown = (address: string) => void;

/** So many requests from one address in a quarter of an hour, and then none until it is over. */
export function limitTries(most: number): SlowDown {
  const tries = attemptCap({ most, windowMs: WINDOW_MS, keys: MOST_STRANGERS });
  return (address) => {
    if (!tries.take(networkOf(address))) {
      throw new ApiError('too_many_requests', 'Too many tries. Wait a few minutes.');
    }
  };
}
