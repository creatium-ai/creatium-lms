import { type Node } from './read.js';

/** A paragraph or a heading: how it reads, and its words by themselves. */
export interface TextLine {
  node: Node;
  key: string;
}
/** The place of a new line, and the place of the old one it is. */
type Pairs = Map<number, number>;

export const toLine = (node: Node): TextLine => ({
  node,
  key: JSON.stringify(node.content ?? []),
});

/** How far a line can be from its old place among changed ones. More costs, and finds nothing. */
const MAX_SHIFT = 50;

/** Lines that read the same are the same ones, in their order, wherever they stand now. */
function unchanged(now: readonly TextLine[], old: readonly TextLine[]): Pairs {
  const places = new Map<string, number[]>();
  // From the end, so the first place is the first one taken.
  for (let at = old.length - 1; at >= 0; at -= 1) {
    const same = places.get(old[at].key) ?? [];
    same.push(at);
    places.set(old[at].key, same);
  }
  const pairs: Pairs = new Map();
  now.forEach(({ key }, at) => {
    const from = places.get(key)?.pop();
    if (from !== undefined) {
      pairs.set(at, from);
    }
  });
  return pairs;
}

interface Taken {
  has: (at: number) => boolean;
}

/** The places from `from` on, or back from it, up to one that is taken. */
function freeFrom(from: number, step: 1 | -1, length: number, taken: Taken): number[] {
  const free: number[] = [];
  for (let at = from; at >= 0 && at < length && !taken.has(at); at += step) {
    free.push(at);
  }
  return step === 1 ? free : free.reverse();
}

const wordsOf = ({ node }: TextLine): Set<string> =>
  new Set(
    (node.content ?? [])
      .map(({ text }) => text ?? ' ')
      .join('')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu),
  );

const shared = (some: ReadonlySet<string>, others: ReadonlySet<string>): number =>
  [...some].filter((word) => others.has(word)).length;

/** A place among the new lines of a gap, and one among its old lines. */
type Match = [number, number];

/** Each old line goes to the new one near it that has the most of its words, if any has one. */
function byWords(now: readonly Set<string>[], old: readonly Set<string>[]): Match[] {
  const shift = Math.min(Math.abs(now.length - old.length), MAX_SHIFT);
  const taken = new Set<number>();
  return old.flatMap((words, at): Match[] => {
    let best = { place: -1, count: 0 };
    for (let place = Math.max(at - shift, 0); place <= at + shift && now[place]; place += 1) {
      const count = taken.has(place) ? 0 : shared(words, now[place]);
      best = count > best.count ? { place, count } : best;
    }
    if (best.place < 0) {
      return [];
    }
    taken.add(best.place);
    return [[best.place, at]];
  });
}

const matches = (now: readonly TextLine[], old: readonly TextLine[]): Match[] =>
  now.length === old.length
    ? now.map((_, at) => [at, at])
    : byWords(now.map(wordsOf), old.map(wordsOf));

/**
 * Which old line each new one is. What still reads the same is found first. Changed lines between
 * two of those are the old lines that stood there: one by one when there are as many, else by
 * their words.
 */
export function sameLines(now: readonly TextLine[], old: readonly TextLine[]): Pairs {
  const pairs = unchanged(now, old);
  const taken = new Set(pairs.values());
  const stoodBetween = (before: number, after: number): number[] => {
    const next = freeFrom(before + 1, 1, old.length, taken);
    return next.length > 0 ? next : freeFrom(after - 1, -1, old.length, taken);
  };
  for (let at = 0; at < now.length; at += 1) {
    const changed = freeFrom(at, 1, now.length, pairs);
    const end = at + changed.length;
    const stood = stoodBetween(pairs.get(at - 1) ?? -1, pairs.get(end) ?? old.length);
    const found = matches(
      changed.map((place) => now[place]),
      stood.map((place) => old[place]),
    );
    for (const [to, from] of found) {
      pairs.set(changed[to], stood[from]);
      taken.add(stood[from]);
    }
    at = end;
  }
  return pairs;
}
