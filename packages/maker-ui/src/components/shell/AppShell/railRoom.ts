const ROOM = '--maker-rail-room';
const FULL = 8;

// The rail with nine places is 880px high at its full spacing, and 584px at its closest. In between
// it gives up exactly what the window lacks, so nothing is hidden and no gap opens at its foot.
const TALL = 880;
const LOW = 584;

/** How much of its spacing the rail keeps in a window this high: 8px is all of it, 0 the least. */
export const railRoom = (height: string): Record<string, string> => ({
  [ROOM]: `clamp(0px, calc((${height} - ${LOW}px) / ${(TALL - LOW) / FULL}), ${FULL}px)`,
});

/** A measure of the rail that goes from `most` to `least` as the window gets lower. */
export const railSpace = (least: number, most: number): string =>
  `calc(${least}px + var(${ROOM}, ${FULL}px) * ${(most - least) / FULL})`;
