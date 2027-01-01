import { type OpensFor } from '../items/for-people.js';
import { type OpeningCondition, type OpensWhen } from '../items/opens-when.js';

interface Waiting {
  id?: string;
  opensWhen?: OpensWhen | null;
  opensFor?: OpensFor | null;
}

/** The modules of a course as they will be, as far as one can wait for another. */
export type WaitingModules = readonly (Waiting & {
  items: readonly (Waiting & { optional?: boolean })[];
})[];

/** A module and its lesson can have one id: that of a course that was divided. */
const lesson = (id: string) => `lesson ${id}`;
const opened = (id: string) => `opened ${id}`;
const done = (id: string) => `done ${id}`;

const targetOf = (condition: OpeningCondition): string =>
  'lesson' in condition ? lesson(condition.lesson) : done(condition.module);
const askedBy = ({ opensWhen }: Waiting): string[] => (opensWhen?.conditions ?? []).map(targetOf);

/**
 * What must happen before what. A lesson needs its module open, and a module is done with its
 * required lessons. It needs to be open for that even while it is empty, so a lesson that is added
 * to it later never closes a circle. A hidden lesson counts, as it can be shown at any time.
 */
function needsOf(modules: WaitingModules): Map<string, string[]> {
  const needs = new Map<string, string[]>();
  modules.forEach(({ id: moduleId, items, ...module }, place) => {
    const key = moduleId ?? `new ${place}`;
    const required = items.flatMap(({ id, optional }) => (id && !optional ? [lesson(id)] : []));
    needs.set(opened(key), askedBy(module));
    needs.set(done(key), [opened(key), ...required]);
    for (const { id, ...item } of items) {
      if (id) {
        needs.set(lesson(id), [opened(key), ...askedBy(item)]);
      }
    }
  });
  return needs;
}

/** Whether something waits for itself, over however many others: then nobody could ever open it. */
export function hasCircle(modules: WaitingModules): boolean {
  const needs = needsOf(modules);
  const isFree = new Map<string, boolean>();
  const visit = (key: string): boolean => {
    const known = isFree.get(key);
    if (known !== undefined) {
      return known;
    }
    // Said before it is known: met again on the way down, it is part of a circle.
    isFree.set(key, false);
    const free = (needs.get(key) ?? []).every(visit);
    isFree.set(key, free);
    return free;
  };
  return ![...needs.keys()].every(visit);
}

/**
 * Whether a condition names something that is not in the course. One that was there before may stay:
 * what it named was taken out since, and it asks for nothing any more.
 */
export function namesUnknown(modules: WaitingModules, before: WaitingModules): boolean {
  const holders = (all: WaitingModules): Waiting[] => all.flatMap((m) => [m, ...m.items]);
  const ids = modules.flatMap(({ id, items }) => [
    ...(id ? [done(id)] : []),
    ...items.flatMap((item) => (item.id ? [lesson(item.id)] : [])),
  ]);
  const known = new Set([...ids, ...holders(before).flatMap(askedBy)]);
  return holders(modules)
    .flatMap(askedBy)
    .some((target) => !known.has(target));
}

/** The same without what names this lesson. Null once nothing is left. */
export function withoutLesson(when: OpensWhen | null, id: string): OpensWhen | null {
  const conditions = (when?.conditions ?? []).filter(
    (condition) => !('lesson' in condition) || condition.lesson !== id,
  );
  return when && conditions.length > 0 ? { ...when, conditions } : null;
}
