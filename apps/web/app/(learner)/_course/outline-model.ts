import type { AttemptProgress } from '@open-lms/contracts';
import type { MyItem, MyModule, MyOutline } from '../../_api/my-outline';
import { UNTITLED } from '../../admin/(shell)/courses/_modules/draft';
import { movedOn } from './moved-on';
import type { Playable } from './use-course';

/** Where one item is in its course. */
export interface Place {
  item: MyItem;
  module: MyModule;
  /** Its number in its module, from 1. */
  number: number;
  previous: MyItem | null;
  next: MyItem | null;
}

export const itemsOf = ({ modules }: MyOutline): MyItem[] =>
  modules.flatMap((module) => module.items);

/** The editor saves a blank name as "Untitled". Number only the modules a learner sees. */
export const visibleModules = (modules: MyModule[]): MyModule[] =>
  modules
    .filter(({ items }) => items.length > 0)
    .map((module, index) =>
      module.title === UNTITLED ? { ...module, title: `Module ${index + 1}` } : module,
    );

/** A course of one item is drawn as a course that was never divided: without a list of one line. */
export const isSingle = (outline: MyOutline): boolean => itemsOf(outline).length === 1;

/** Null once the item is not in the course any more. */
export function placeOf(outline: MyOutline, itemId: string): Place | null {
  const all = itemsOf(outline);
  const at = all.findIndex((item) => item.id === itemId);
  const module = outline.modules.find(({ items }) => items.some((item) => item.id === itemId));
  const item = all[at];
  if (item === undefined || module === undefined) {
    return null;
  }
  return {
    item,
    module,
    number: module.items.indexOf(item) + 1,
    previous: all[at - 1] ?? null,
    next: all[at + 1] ?? null,
  };
}

/** The item as the players take a course: they play either. */
export const playableOf = (outline: MyOutline, item: MyItem): Playable => ({
  state: item.state,
  available: outline.available,
  completedAt: item.attempt?.completedAt ?? null,
  attempt: item.attempt,
  course: item,
});

function itemAfter(item: MyItem, attempt: AttemptProgress): MyItem {
  const done = item.state === 'completed' || attempt.completedAt !== null;
  return { ...movedOn(item), attempt, state: done ? 'completed' : 'in_progress' };
}

/** A lesson that waited for one now finished waits no more; those further on still do. */
function unlockedBy(item: MyItem, finishedId: string | null): MyItem {
  if (item.opensAfter === undefined || item.opensAfter.id !== finishedId) {
    return item;
  }
  const { opensAfter: _gone, ...open } = item;
  return open as MyItem;
}

/** The outline with the server's answer about one item in it. The course itself is read again. */
export function withAttemptAt(
  outline: MyOutline,
  itemId: string,
  attempt: AttemptProgress,
): MyOutline {
  const finishedId = attempt.completedAt === null ? null : itemId;
  const answered = (item: MyItem): MyItem =>
    item.id === itemId ? itemAfter(item, attempt) : unlockedBy(item, finishedId);
  return {
    ...outline,
    modules: outline.modules.map((module) => ({ ...module, items: module.items.map(answered) })),
  };
}

/** Where to send someone who came to a locked lesson: the first still to do that opens. */
export const openNext = (outline: MyOutline): MyItem | undefined =>
  itemsOf(outline).find((item) => item.state !== 'completed' && !item.opensAfter);

export const doneIn = (items: readonly Pick<MyItem, 'state'>[]): number =>
  items.filter(({ state }) => state === 'completed').length;
