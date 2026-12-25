import { z } from 'zod';

/** A part of a video that was played: from and to, in seconds. */
export const Stretch = z.tuple([z.number(), z.number()]);
export type Stretch = z.infer<typeof Stretch>;

/** The most parts that are kept of one video. */
export const MAX_STRETCHES = 100;
// The player looks a few times a second, so a pause can leave a hole this small.
const TOUCHING_SECONDS = 1;

/** Where a new part begins: after the widest holes, and never more of them than are kept. */
function beginnings(sorted: readonly Stretch[]): Set<number> {
  let end = 0;
  const holes = sorted.map(([from, to], at) => {
    const hole = from - end;
    end = Math.max(end, to);
    return { at, hole };
  });
  const wide = holes.slice(1).filter(({ hole }) => hole > TOUCHING_SECONDS);
  const widest = wide.sort((a, b) => b.hole - a.hole).slice(0, MAX_STRETCHES - 1);
  return new Set(widest.map(({ at }) => at));
}

/**
 * The parts of a video that were seen, in order and each once. What lies outside the video is
 * dropped. Of too many parts the nearest are joined, so nothing that was seen is lost.
 */
export function joinStretches(given: readonly Stretch[], lengthSeconds: number): Stretch[] {
  const inside = given
    .map(([from, to]): Stretch => [Math.max(0, from), Math.min(lengthSeconds, to)])
    .filter(([from, to]) => to > from)
    .sort(([a], [b]) => a - b);
  const begins = beginnings(inside);
  const joined: Stretch[] = [];
  inside.forEach(([from, to], at) => {
    const last = joined.at(-1);
    if (last && !begins.has(at)) {
      last[1] = Math.max(last[1], to);
    } else {
      joined.push([from <= TOUCHING_SECONDS ? 0 : from, to]);
    }
  });
  return joined;
}

/** How long the parts are together. They are joined already, so no second counts twice. */
export const secondsIn = (joined: readonly Stretch[]): number =>
  joined.reduce((sum, [from, to]) => sum + (to - from), 0);
