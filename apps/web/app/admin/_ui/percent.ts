const WHOLE = 100;
const MOST_SO_FAR = 0.99;

/** `part` of `all` in whole percent, rounded down: 100% only when it is everything. */
export const percentOfAll = (part: number, all: number): number =>
  // Multiplied first: 29 / 100 * 100 comes out a little under 29.
  Math.floor((part * WHOLE) / all);

/** How many of all are done, for the words: 0% only when nobody is, 100% only when everyone is. */
export function percentDone(completed: number, learners: number): number {
  const percent = percentOfAll(completed, learners);
  return completed > 0 ? Math.max(1, percent) : percent;
}

/** How far someone is who is not done, 0 to 1, for a bar: a course can report all of it before. */
export const shareSoFar = (share: number): number => Math.min(MOST_SO_FAR, share);

/** The same in whole percent, for the words. Until they are done they never read 100%. */
export const percentSoFar = (share: number): number =>
  Math.floor(shareSoFar(share) * WHOLE + Number.EPSILON * WHOLE);
