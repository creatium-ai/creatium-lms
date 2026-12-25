import type { StoredItem } from './send';

/** What a package with several lessons became. */
export interface AddedLessons {
  count: number;
  /** The names of the modules they are in, in the order of the course. */
  modules: string[];
}

/** Nothing for a package that became one lesson. */
export function lessonsOf({ itemIds = [], course }: StoredItem): AddedLessons | undefined {
  if (itemIds.length < 2) {
    return undefined;
  }
  const isNew = new Set(itemIds);
  const homes = course.modules.filter(({ items }) => items.some(({ id }) => isNew.has(id)));
  return { count: itemIds.length, modules: homes.flatMap(({ title }) => title ?? []) };
}
