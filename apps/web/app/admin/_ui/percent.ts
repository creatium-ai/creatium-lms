const WHOLE = 100;

/** `part` of `all` in whole percent, rounded down: 100% only when it is everything. */
export const percentOfAll = (part: number, all: number): number =>
  // Multiplied first: 29 / 100 * 100 comes out a little under 29.
  Math.floor((part * WHOLE) / all);

/** How far someone is, from a share of 0 to 1. Until they are done they never read 100%. */
export const percentSoFar = (share: number): number =>
  Math.min(WHOLE - 1, Math.floor(share * WHOLE + Number.EPSILON * WHOLE));
