import { applyChange, itemAt, type Change } from './changes';
import {
  arrivedAs,
  calledIn,
  isPackage,
  sameContent,
  sameItem,
  type Draft,
  type DraftItem,
  type DraftModule,
} from './draft';
import { notMoved } from './not-moved';

/** The modules before anyone changed them, and as someone else saved them since. */
export interface Sides {
  base: Draft;
  stored: Draft;
}

const moduleAt = (draft: Draft, key: string): DraftModule | undefined =>
  draft.find((module) => module.key === key);

const itemsOf = (draft: Draft): DraftItem[] => draft.flatMap(({ items }) => items);

/** Only what was changed here is this side's. For the rest, theirs is the newer one. */
const newerOf = <T>(mine: T, was: T, theirs: T): T => (mine === was ? theirs : mine);

function itemAgain({ base, stored }: Sides, item: DraftItem): DraftItem {
  const was = itemAt(base, item.key);
  const theirs = itemAt(stored, item.key);
  if (!was || !theirs) {
    return item;
  }
  return {
    ...item,
    title: newerOf(item.title, was.title, theirs.title),
    optional: newerOf(Boolean(item.optional), Boolean(was.optional), Boolean(theirs.optional)),
    description: newerOf(item.description, was.description, theirs.description),
    content: sameContent(item.content, was.content) ? theirs.content : item.content,
  };
}

function titleAgain({ base, stored }: Sides, key: string, title: string): string {
  const was = moduleAt(base, key);
  const theirs = moduleAt(stored, key);
  return was && theirs ? newerOf(title, was.title, theirs.title) : title;
}

type Adding<Kind extends Change['do']> = Extract<Change, { do: Kind }>;

function hiddenAgain({ base, stored }: Sides, change: Adding<'hide'>): boolean {
  const at = change.of === 'module' ? moduleAt : itemAt;
  const [was, theirs] = [at(base, change.key), at(stored, change.key)];
  return was && theirs
    ? newerOf(change.hidden, Boolean(was.hidden), Boolean(theirs.hidden))
    : change.hidden;
}

const canGo = (now: Draft, item: DraftItem): boolean =>
  !isPackage(item.content) && sameItem(item, itemAt(now, item.key));

/** What was added may have been saved after all. Then only what was typed is put back. */
function moduleOnce(now: Draft, change: Adding<'add_module'>): Change | null {
  const { key, title } = change.module;
  const there = moduleAt(now, key);
  if (!there) {
    return change;
  }
  return there.title === title ? null : { do: 'rename_module', key, title };
}

function itemOnce(now: Draft, change: Adding<'add_item'>): Change | null {
  const { home, item } = change;
  if (!itemAt(now, item.key)) {
    return change;
  }
  return arrivedAs(item, itemAt(now, item.key)) ? null : { do: 'change_item', home, item };
}

/**
 * A change as it is done again on `now`; null when there is nothing left of it to do. A removal
 * takes away only what is still as it was, and never a package: nothing here tells whether someone
 * uploaded another one in between.
 */
function changeAgain(sides: Sides, now: Draft, change: Change): Change | null {
  switch (change.do) {
    case 'add_module':
      return moduleOnce(now, change);
    case 'add_item':
      return itemOnce(now, change);
    case 'rename_module':
      return { ...change, title: titleAgain(sides, change.key, change.title) };
    case 'hide':
      return { ...change, hidden: hiddenAgain(sides, change) };
    case 'change_item':
      return { ...change, item: itemAgain(sides, change.item) };
    case 'remove_module':
      return { ...change, holding: change.holding.filter(({ content }) => !isPackage(content)) };
    case 'remove_item':
      return canGo(now, change.item) ? change : null;
    default:
      return change;
  }
}

const isBlank = ({ id, title, items }: DraftModule): boolean =>
  id === null && title === '' && items.length === 0;

/**
 * The same changes done on what someone else saved in between. What they did stays, and so does
 * what was done here; where both changed the same thing, this side's is the later one. The log
 * comes back as what was done to get from theirs to this.
 */
export function redo(sides: Sides, log: readonly Change[]): { draft: Draft; log: Change[] } {
  let draft = sides.stored;
  const again: Change[] = [];
  for (const change of log) {
    const next = changeAgain(sides, draft, change);
    if (next) {
      draft = applyChange(draft, next);
      again.push(next);
    }
  }
  const used = draft.filter((module) => !isBlank(module));
  return { draft: used.length > 0 ? used : draft, log: again };
}

const sameTitle = (one: { title: string }, other: { title: string }): boolean =>
  one.title === other.title;

const sameHidden = (one: { hidden?: boolean }, other: { hidden?: boolean }): boolean =>
  Boolean(one.hidden) === Boolean(other.hidden);

const sameModule = (one: DraftModule, other: DraftModule): boolean =>
  sameTitle(one, other) && sameHidden(one, other);

/** An item with the key of the module it is in. Its place among the others there is left out. */
interface Placed extends DraftItem {
  moduleKey: string;
}

const placedIn = (draft: Draft): Placed[] =>
  draft.flatMap(({ key, items }) => items.map((item) => ({ ...item, moduleKey: key })));

const placedAt = (draft: Draft, key: string): Placed | undefined =>
  placedIn(draft).find((item) => item.key === key);

const ASPECTS: readonly ((one: Placed, other: Placed) => boolean)[] = [
  sameTitle,
  sameHidden,
  (one, other) => one.moduleKey === other.moduleKey,
  (one, other) => Boolean(one.optional) === Boolean(other.optional),
  (one, other) => one.description === other.description,
  (one, other) => sameContent(one.content, other.content),
];

const isSameItem = (one: Placed, other: Placed): boolean =>
  ASPECTS.every((same) => same(one, other));

/** The names of what both sides changed. */
export interface Clashes {
  /** They changed or removed it too, and it is as this side left it. */
  shown: readonly string[];
  /** They removed it, and what was typed in it here went with it. */
  gone: readonly string[];
  /** It was moved here, to a module that they removed or filled. */
  unmoved: readonly string[];
}
export const NO_CLASHES: Clashes = { shown: [], gone: [], unmoved: [] };

/** Whether one of these is still as this side has it, and they left it otherwise. */
function isOverruled<T>(
  { was, theirs, mine }: { was?: T; theirs?: T; mine: T },
  aspects: readonly ((one: T, other: T) => boolean)[],
): boolean {
  if (!theirs) {
    return was !== undefined;
  }
  return aspects.some((same) => !(was && same(theirs, was)) && !same(theirs, mine));
}

const asCalled = (modules: Draft, among: Draft): { title: string }[] =>
  modules.map((module) => ({ title: calledIn(among, module) }));

/** `mine`: the list as this side left it. `draft`: as it is with both. */
export function clashesOf({ base, stored }: Sides, mine: Draft, draft: Draft): Clashes {
  const changed = draft.filter((module) => {
    const [was, theirs] = [base, stored].map((side) => moduleAt(side, module.key));
    return isOverruled({ was, theirs, mine: module }, [sameTitle, sameHidden]);
  });
  const lost = mine.filter((module) => {
    const was = moduleAt(base, module.key);
    return was && !sameModule(was, module) && !moduleAt(draft, module.key);
  });
  const shown = [
    ...asCalled(changed, draft),
    ...placedIn(draft).filter((item) => {
      const [was, theirs] = [base, stored].map((side) => placedAt(side, item.key));
      return isOverruled({ was, theirs, mine: item }, ASPECTS);
    }),
  ];
  const gone = [
    ...asCalled(lost, mine),
    ...placedIn(mine).filter((item) => {
      const was = placedAt(base, item.key);
      return was && !isSameItem(was, item) && !itemAt(draft, item.key);
    }),
  ];
  const names = (things: readonly { title: string }[]) => things.map(({ title }) => title);
  const unmoved = notMoved({ base, stored, mine, draft });
  return { shown: names(shown), gone: names(gone), unmoved: names(unmoved) };
}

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
  pair(modules, stored, sameTitle);
  return ids;
}
