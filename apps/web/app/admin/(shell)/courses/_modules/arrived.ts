import { arrivedAs, sameContent, type Draft, type DraftItem, type DraftModule } from './draft';
import type { Sides } from './merge';

const itemsOf = (draft: Draft): DraftItem[] => draft.flatMap(({ items }) => items);

const newThings = <T extends { key: string; id: string | null }>(list: readonly T[]): T[] =>
  list.filter(({ id }) => id === null);

/**
 * The ids of what was new in saves that never got an answer, where it is stored now. One of them
 * may have arrived before someone else's save, and adding it again would put it there twice.
 */
export function idsOfArrived(sent: readonly Draft[], { base, stored }: Sides): Map<string, string> {
  const ids = new Map<string, string>();
  const known = new Set([...base, ...itemsOf(base)].map(({ key }) => key));
  const pair = <T extends { key: string }>(
    mine: readonly T[],
    theirs: readonly T[],
    same: (one: T, other: T) => boolean,
  ) => {
    for (const one of mine.filter(({ key }) => !ids.has(key))) {
      const other = theirs.find((two) => !known.has(two.key) && same(one, two));
      if (other) {
        ids.set(one.key, other.key);
        known.add(other.key);
      }
    }
  };
  const items = newThings(sent.flatMap(itemsOf));
  pair(items, itemsOf(stored), arrivedAs);
  // Renamed by them: the same content says it is that one. A tool sent without a link has no
  // content to go by, so another lesson in the same tool is never taken for it.
  pair(items, itemsOf(stored), (one, other) => sameContent(one.content, other.content));
  const modules = newThings(sent.flat());
  const holds = (one: DraftModule, other: DraftModule) =>
    one.items.some(({ key }) => other.items.some((item) => item.key === ids.get(key)));
  pair(modules, stored, holds);
  pair(modules, stored, (one, other) => one.title === other.title);
  return ids;
}
