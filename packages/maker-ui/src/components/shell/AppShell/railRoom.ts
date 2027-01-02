const ROOM = '--maker-rail-room';
const FULL = 8;

// The rail with ten places and a tile under its brand is 990px high at its full spacing, and
// 670px at its closest. In between it gives up exactly what the window lacks, so nothing is hidden
// and no gap opens at its foot.
const TALL = 990;
const LOW = 670;

/**
 * Lower still. Without that tile ten places need 625px. Once the lines above and below them go, and
 * the last spare pixels round the mark and the places, they need 596px.
 */
export const LOWEST = '@media (max-height: 629.95px)';

/**
 * The last 6px that ten places lack in a window of 590px come from over the account. No arrow hangs
 * there then: all places are in sight.
 */
export const JUST_ENOUGH = '@media (min-height: 590px) and (max-height: 595.95px)';
export const JUST_ENOUGH_OVER_ACCOUNT = 18;

/** How much of its spacing the rail keeps in a window this high: 8px is all of it, 0 the least. */
export const railRoom = (height: string): Record<string, string> => ({
  [ROOM]: `clamp(0px, calc((${height} - ${LOW}px) / ${(TALL - LOW) / FULL}), ${FULL}px)`,
});

/** A measure of the rail that goes from `most` to `least` as the window gets lower. */
export const railSpace = (least: number, most: number): string =>
  `calc(${least}px + var(${ROOM}, ${FULL}px) * ${(most - least) / FULL})`;
