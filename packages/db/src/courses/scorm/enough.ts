/** Sets of lessons. To complete all of one set is enough. */
export type Sets = string[][];

/** Beyond this many the page is told to wait for every lesson, as before. */
const MOST = 200;

/** In how many ways `count` of `all` can be chosen, as far as it matters here. */
function waysOf(all: number, count: number): number {
  let ways = 1;
  for (let at = 1; at <= Math.min(count, all - count) && ways <= MOST; at += 1) {
    ways = (ways * (all - at + 1)) / at;
  }
  return ways;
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
  const longest = Math.max(1, ...parts.map((sets) => sets.length));
  if (waysOf(parts.length, count) * longest ** count > MOST) {
    return [[...new Set(parts.flat(2))]];
  }
  return pick(parts, count).map((ids) => [...new Set(ids)]);
}
