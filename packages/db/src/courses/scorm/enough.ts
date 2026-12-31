/** Sets of lessons. To complete all of one set is enough. */
export type Sets = string[][];

/** Beyond this many the page is told to wait for every lesson, as before. */
const MOST = 200;

/** In how many ways `count` of the parts can be met. */
function waysOf(parts: readonly Sets[], count: number): number {
  const ways = [1, ...Array<number>(count).fill(0)];
  for (const { length } of parts) {
    for (let met = count; met > 0; met -= 1) {
      ways[met] += ways[met - 1] * length;
    }
  }
  return ways[count];
}

function pick(parts: readonly Sets[], count: number): Sets {
  const [first, ...rest] = parts;
  if (count === 0) {
    return [[]];
  }
  if (first === undefined || count > parts.length) {
    return [];
  }
  const withFirst = pick(rest, count - 1).flatMap((after) =>
    first.map((ids) => [...ids, ...after]),
  );
  return [...withFirst, ...pick(rest, count)];
}

/** What is enough for `count` of the parts of a rule that are still to be met. */
export function enoughOf(parts: readonly Sets[], count: number): Sets {
  if (waysOf(parts, count) > MOST) {
    return [[...new Set(parts.flat(2))]];
  }
  return pick(parts, count).map((ids) => [...new Set(ids)]);
}
