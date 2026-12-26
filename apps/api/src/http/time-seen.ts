import { type SeenTime } from '@open-lms/contracts';

/** The time a sender saw: null when nothing was there, undefined when they did not say. */
export function timeSeen(seen: SeenTime | undefined): Date | null | undefined {
  if (seen === undefined) {
    return undefined;
  }
  return seen === 'none' ? null : new Date(seen);
}
