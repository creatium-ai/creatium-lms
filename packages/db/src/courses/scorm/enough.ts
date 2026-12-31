/** Sets of lessons. To complete all of one set is enough. */
export type Sets = string[][];

/** Beyond this many the page is told to wait for every lesson, as before. */
const MOST = 200;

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
  const ways = count === parts.length ? 1 : 2 ** parts.length;
  const longest = Math.max(1, ...parts.map((sets) => sets.length));
  if (ways * longest ** count > MOST) {
    return [[...new Set(parts.flat(2))]];
  }
  return pick(parts, count).map((ids) => [...new Set(ids)]);
}
