import type { AttemptProgress } from '@open-lms/contracts';
import type { MyItem, MyModule, MyOutline } from '../../_api/my-outline';
import { moduleName } from '../../_api/module-name';
import { openFirst } from '../_learning/open-first';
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

/** One without a name is called by its place among the modules a learner sees. */
export const visibleModules = (modules: MyModule[]): MyModule[] =>
  modules
    .filter(({ items }) => items.length > 0)
    .map((module, index) =>
      module.title === null ? module : { ...module, title: moduleName(module.title, index + 1) },
    );

/** A course of one item is drawn as a course that was never divided: without a list of one line. */
export const isSingle = (outline: MyOutline): boolean => itemsOf(outline).length === 1;

/** What its author wrote between the lessons. */
const hasTexts = ({ modules }: MyOutline): boolean =>
  modules.some(({ items, textBelow }) => textBelow || items.some(({ textAbove }) => textAbove));

/** The lesson that a course opens as. With a text around it, the course shows its list. */
export const opensAs = (outline: MyOutline): MyItem | undefined =>
  isSingle(outline) && !hasTexts(outline) ? itemsOf(outline)[0] : undefined;

/** Its only lesson reads as the course itself. */
export const isWhole = (outline: MyOutline): boolean => opensAs(outline) !== undefined;

/** Someone marked the course as completed for the learner, whatever they opened. */
export const isMarkedDone = (outline: MyOutline): boolean =>
  outline.state === 'completed' && outline.completedByHand === true;

/** The course can be finished even while its only lesson is still open. */
export const isMarkedSingle = (outline: MyOutline): boolean =>
  isMarkedDone(outline) && isSingle(outline);

/** Every required item too, also one that was added after the course was completed. */
export const allDone = (outline: MyOutline): boolean => {
  const items = requiredItems(outline);
  return items.length > 0 && outline.state === 'completed' && doneIn(items) === items.length;
};

/** Nothing is left to do in the course, so a lesson can say so of the whole course. */
export const isCourseDone = (outline: MyOutline): boolean =>
  isMarkedSingle(outline) || allDone(outline);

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

/** What is played has its title under it. What is read, or still locked, begins with it. */
const READ: readonly MyItem['kind'][] = [
  'page',
  'session',
  'questions',
  'collection',
  'assignment',
  'poll',
];
export const isRead = ({ kind, hasPage, opensAfter }: MyItem): boolean =>
  READ.includes(kind) || hasPage === true || opensAfter !== undefined;

/** What is said of a lesson under it. A collection says itself what to add, over its form. */
export const textUnder = ({ kind, description, opensAfter }: MyItem): string | null =>
  kind === 'collection' && opensAfter === undefined ? null : description;

/** The item as the players take a course: they play either. */
export const playableOf = (outline: MyOutline, item: MyItem): Playable => ({
  state: item.state,
  available: outline.available,
  endsAt: outline.endsAt,
  ended: outline.ended,
  completedAt: item.attempt?.completedAt ?? null,
  attempt: item.attempt,
  course: item,
});

function itemAfter(item: MyItem, attempt: AttemptProgress): MyItem {
  const done = item.state === 'completed' || attempt.completedAt !== null;
  return { ...movedOn(item), attempt, state: done ? 'completed' : 'in_progress' };
}

type Ordered = Pick<MyItem, 'id' | 'title' | 'state' | 'optional'> & {
  /** When its own date comes, if it has not. */
  opensAt?: string | null;
};
type Before = Pick<NonNullable<MyItem['opensAfter']>, 'id' | 'title' | 'opensAt'>;

/** It has a date to come, so it names itself, and no lesson opens it. In a preview it is open. */
export const isOwnDay = ({ opensAt, alternatives }: NonNullable<MyItem['opensAfter']>): boolean =>
  opensAt !== undefined && alternatives?.length === 0;

const ownDayOf = ({ opensAt, opensAfter }: MyItem): string | undefined =>
  opensAfter && isOwnDay(opensAfter) ? opensAfter.opensAt : opensAt;

/** The later of two dates to come. */
function dateOf(opensAt: string | null | undefined, before: Before | undefined) {
  const times = [opensAt, before?.opensAt].flatMap((time) => time ?? []);
  const [latest] = times.sort((one, other) => Date.parse(other) - Date.parse(one));
  return latest ? { opensAt: latest } : {};
}

/**
 * What each lesson that cannot be opened yet opens after: the last one before it that is still to
 * be completed. The server's rule (packages/db, in-order.ts), held to the same table of cases.
 */
export function opensAfterIn(lessons: readonly Ordered[]): Map<string, Before> {
  const waiting = new Map<string, Before>();
  let toDo: Before | undefined;
  for (const { id, title, state, optional, opensAt } of lessons) {
    if (toDo && state === 'not_started') {
      waiting.set(id, toDo);
    }
    if (!optional && state !== 'completed') {
      toDo = { id, title, ...dateOf(opensAt, toDo) };
    }
  }
  return waiting;
}

// The client cannot see package statuses or tell when the course order must give way.
export function needsOrderCheck(outline: MyOutline) {
  return itemsOf(outline).some((item) => item.hasPrerequisites || item.opensAfter?.condition);
}

function unlockedBy(outline: MyOutline, finishedId: string): MyOutline {
  if (needsOrderCheck(outline)) {
    return outline;
  }
  const lessons = itemsOf(outline).map((item) => ({ ...item, opensAt: ownDayOf(item) }));
  const waiting = opensAfterIn(lessons);
  return mapItems(outline, (item) => {
    if (item.opensAfter?.alternatives || item.opensAfter?.id !== finishedId) {
      return item;
    }
    const { opensAfter: _gone, ...open } = item;
    const after = waiting.get(item.id);
    return (after ? { ...open, opensAfter: after } : open) as MyItem;
  });
}

const mapItems = (outline: MyOutline, change: (item: MyItem) => MyItem): MyOutline => ({
  ...outline,
  modules: outline.modules.map((module) => ({ ...module, items: module.items.map(change) })),
});

/** The outline with the server's answer about one item in it. The course itself is read again. */
export function withAttemptAt(
  outline: MyOutline,
  itemId: string,
  attempt: AttemptProgress,
): MyOutline {
  const answered = mapItems(outline, (item) =>
    item.id === itemId ? itemAfter(item, attempt) : item,
  );
  return attempt.completedAt === null ? answered : unlockedBy(answered, itemId);
}

/** Where to send someone who came to a locked lesson: the first still to do that opens. */
export const openNext = (outline: MyOutline): MyItem | undefined =>
  openFirst(itemsOf(outline).map(toStep))?.item;

const toStep = (item: MyItem) => ({
  id: item.id,
  optional: item.optional,
  done: item.state === 'completed',
  waitsFor: waitsForOf(item),
  item,
});

/** The lessons that can open this one. None at all: it is closed for good, or until its own day. */
export const waitsForOf = ({ opensAfter }: MyItem): readonly string[] | undefined =>
  opensAfter && (opensAfter.alternatives ?? [opensAfter.id]);

export const requiredItems = (outline: MyOutline): MyItem[] =>
  itemsOf(outline).filter((item) => !item.optional);

export const doneIn = (items: readonly Pick<MyItem, 'state'>[]): number =>
  items.filter(({ state }) => state === 'completed').length;
