import { isDeepStrictEqual } from 'node:util';
import { type PollJson } from '../../schema.js';
import { type HeldItems } from './fill.js';
import { type PlacedItem } from './plan.js';

/** Whether every answer there was is still there, in the same words. More of them is fine. */
const keepsAll = (was: PollJson, now: PollJson): boolean =>
  was.options.every(({ id, text }) =>
    now.options.some((option) => option.id === id && option.text === text),
  );

/**
 * Whether a change would alter what people answered, or what they were told about their names.
 * Another question in the same poll is for the author to weigh: a typo must be able to go.
 */
export function breaksPoll({ id, poll }: PlacedItem, held: HeldItems): boolean {
  const before = held.get(id);
  if (!before?.answered || !before.poll) {
    return false;
  }
  return !poll || poll.withNames !== before.poll.withNames || !keepsAll(before.poll, poll);
}

/** Whether a change would alter how an assignment is reviewed after work was given out. */
export function breaksReviews({ id, peerReview }: PlacedItem, held: HeldItems): boolean {
  const before = held.get(id);
  return (
    before?.answered === true &&
    before.kind === 'assignment' &&
    !isDeepStrictEqual(before.peerReview ?? null, peerReview ?? null)
  );
}
