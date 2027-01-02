import { MAX_COURSE_ITEMS, MAX_COURSE_MODULES, MAX_MODULE_ITEMS } from '@open-lms/contracts';
import type { ShownContent } from '../../../../_api/course-shape';
import type { DraftOpening } from './opening';
import {
  changedTo,
  isPackage,
  isUploadedVideo,
  needsUpload,
  pageOf,
  sameItem,
  type Draft,
  type DraftItem,
  type DraftModule,
} from './draft';

/** A place for an item: a module, and how many of its items come before. */
export interface Place {
  moduleKey: string;
  index: number;
}

/** The module an item belongs in, with what it needs in case it has to be made again. */
export type Home = Pick<DraftModule, 'key' | 'title' | 'hidden' | 'opens' | 'textBelow'>;

export const homeOf = ({ key, title, hidden, opens, textBelow }: DraftModule): Home => ({
  ...{ key, title },
  ...(hidden && { hidden }),
  ...(opens && { opens }),
  ...(textBelow && { textBelow }),
});

/** One thing a person did to the list. Kept as data, so it can be done again on a newer list. */
export type Change =
  | { do: 'add_module'; module: DraftModule }
  | { do: 'rename_module'; key: string; title: string }
  | { do: 'move_module'; key: string; index: number }
  /** Out of sight for learners, or back in it. */
  | { do: 'hide'; of: 'module' | 'item'; key: string; hidden: boolean }
  /** That of a lesson goes with its other settings. */
  | { do: 'open_module'; key: string; opens?: DraftOpening }
  /** The text before a lesson, or after the last one of a module. Null: none any more. */
  | { do: 'write_text'; of: 'module' | 'item'; key: string; text: string | null }
  /** `holding`: the items it had, which go with it. */
  | { do: 'remove_module'; key: string; holding: readonly DraftItem[] }
  | { do: 'add_item'; home: Home; item: DraftItem }
  | { do: 'change_item'; home: Home; item: DraftItem }
  | { do: 'move_item'; key: string; place: Place }
  | { do: 'remove_item'; item: DraftItem };

const inside = <T>(list: readonly T[], at: number, one: T): T[] => [
  ...list.slice(0, at),
  one,
  ...list.slice(at),
];

export const canAddModule = (draft: Draft): boolean => draft.length < MAX_COURSE_MODULES;
export const isModuleFull = ({ items }: DraftModule): boolean => items.length >= MAX_MODULE_ITEMS;
const itemsIn = (draft: Draft): number =>
  draft.reduce((count, { items }) => count + items.length, 0);
export const isCourseFull = (draft: Draft): boolean => itemsIn(draft) >= MAX_COURSE_ITEMS;
/** How many more items this module takes. */
export const roomIn = (draft: Draft, { items }: DraftModule): number =>
  Math.max(0, Math.min(MAX_MODULE_ITEMS - items.length, MAX_COURSE_ITEMS - itemsIn(draft)));

/** Where an item is now, or null when it is in none of the modules. */
export function placeOf(draft: Draft, key: string): Place | null {
  for (const module of draft) {
    const index = module.items.findIndex((item) => item.key === key);
    if (index >= 0) {
      return { moduleKey: module.key, index };
    }
  }
  return null;
}

export const itemAt = (draft: Draft, key: string): DraftItem | undefined =>
  draft.flatMap(({ items }) => items).find((item) => item.key === key);

const changeModule = (
  draft: Draft,
  key: string,
  change: (module: DraftModule) => DraftModule,
): Draft => draft.map((module) => (module.key === key ? change(module) : module));

const withoutItem = (draft: Draft, key: string): Draft =>
  draft.map((module) => ({ ...module, items: module.items.filter((item) => item.key !== key) }));

function moveModule(draft: Draft, key: string, index: number): Draft {
  const module = draft.find((one) => one.key === key);
  return module
    ? inside(
        draft.filter((one) => one !== module),
        index,
        module,
      )
    : draft;
}

/** A module stays when it holds something else than what was there when it was removed. */
function removeModule(draft: Draft, key: string, holding: readonly DraftItem[]): Draft {
  return draft.flatMap((module) => {
    if (module.key !== key) {
      return [module];
    }
    const others = module.items.filter((item) => !holding.some((one) => sameItem(item, one)));
    return others.length > 0 ? [{ ...module, items: others }] : [];
  });
}

/** At the end of its module, which is made again when it is gone. */
function addItem(draft: Draft, home: Home, item: DraftItem): Draft {
  return draft.some(({ key }) => key === home.key)
    ? changeModule(draft, home.key, (module) => ({ ...module, items: [...module.items, item] }))
    : [...draft, { ...home, id: null, items: [item] }];
}

/**
 * What an item opens after a change to it. What was uploaded there stays: only an upload changes
 * it, and here it may be another one than the change was made on. Of a package only the page
 * around it changes here.
 */
function contentAfter(now: ShownContent, change: ShownContent): ShownContent {
  if (isUploadedVideo(now) && change.kind === 'video') {
    return { ...now, completionPercent: change.completionPercent };
  }
  const isFixed = isPackage(now) && pageOf(now) === null;
  return isFixed || isUploadedVideo(now) || isUploadedVideo(change) ? now : change;
}

/** An item that is gone, as a new one. What was uploaded went with it, and its page is kept. */
function goneItem(draft: Draft, home: Home, item: DraftItem): Draft {
  const pageId = pageOf(item.content);
  if (needsUpload(item) && pageId === null) {
    return draft;
  }
  const content = pageId === null ? item.content : ({ kind: 'page', pageId } as const);
  return addItem(draft, home, { ...item, content, id: null, started: false, answered: undefined });
}

function changeItem(draft: Draft, home: Home, item: DraftItem): Draft {
  const now = itemAt(draft, item.key);
  if (!now) {
    return goneItem(draft, home, item);
  }
  const content = contentAfter(now.content, item.content);
  const changed = changedTo(now, { ...item, content });
  return draft.map((module) => ({
    ...module,
    items: module.items.map((one) => (one === now ? changed : one)),
  }));
}

/** A module and its lesson can have one key: the id of a course that was divided. */
const mark = (
  draft: Draft,
  { of, key }: { of: 'module' | 'item'; key: string },
  now: { module: Partial<DraftModule>; item: Partial<DraftItem> },
): Draft =>
  of === 'module'
    ? changeModule(draft, key, (module) => ({ ...module, ...now.module }))
    : draft.map((module) => ({
        ...module,
        items: module.items.map((item) => (item.key === key ? { ...item, ...now.item } : item)),
      }));

/** A full module takes no more. */
function moveItem(draft: Draft, key: string, { moduleKey, index }: Place): Draft {
  const item = itemAt(draft, key);
  const to = draft.find((module) => module.key === moduleKey);
  if (!item || !to || (!to.items.includes(item) && isModuleFull(to))) {
    return draft;
  }
  return changeModule(withoutItem(draft, key), moduleKey, (module) => ({
    ...module,
    items: inside(module.items, index, item),
  }));
}

type Doing<Kind extends Change['do']> = Extract<Change, { do: Kind }>;

const APPLY: { [Kind in Change['do']]: (draft: Draft, change: Doing<Kind>) => Draft } = {
  add_module: (draft, { module }) => [...draft, module],
  rename_module: (draft, { key, title }) =>
    changeModule(draft, key, (module) => ({ ...module, title })),
  move_module: (draft, { key, index }) => moveModule(draft, key, index),
  hide: (draft, change) => {
    const { hidden } = change;
    return mark(draft, change, { module: { hidden }, item: { hidden } });
  },
  open_module: (draft, { key, opens }) =>
    changeModule(draft, key, (module) => ({ ...module, opens })),
  write_text: (draft, change) => {
    const now = { module: { textBelow: change.text }, item: { textAbove: change.text } };
    return mark(draft, change, now);
  },
  remove_module: (draft, { key, holding }) => removeModule(draft, key, holding),
  add_item: (draft, { home, item }) => addItem(draft, home, item),
  change_item: (draft, { home, item }) => changeItem(draft, home, item),
  move_item: (draft, { key, place }) => moveItem(draft, key, place),
  remove_item: (draft, { item }) => withoutItem(draft, item.key),
};

export const applyChange = (draft: Draft, change: Change): Draft =>
  (APPLY[change.do] as (draft: Draft, change: Change) => Draft)(draft, change);

const isRename = (one: Change | undefined, key: string): boolean =>
  one?.do === 'rename_module' && one.key === key;

/** What was done so far with one more. Typing a name is one change, not one for each letter. */
export function logged(log: readonly Change[], change: Change): readonly Change[] {
  const again = change.do === 'rename_module' && isRename(log.at(-1), change.key);
  return [...(again ? log.slice(0, -1) : log), change];
}
