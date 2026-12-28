import type { StoredItem } from './send';

/** What a package with several lessons became. */
export interface AddedLessons {
  count: number;
  /** The modules they are in, in the order of the course, each with its place from 1. */
  modules: { title: string; place: number }[];
}

/** Nothing for a package that became one lesson. */
export function lessonsOf({ itemIds = [], course }: StoredItem): AddedLessons | undefined {
  if (itemIds.length < 2) {
    return undefined;
  }
  const isNew = new Set(itemIds);
  const modules = course.modules.flatMap(({ title, items }, index) =>
    title !== null && items.some(({ id }) => isNew.has(id)) ? [{ title, place: index + 1 }] : [],
  );
  return { count: itemIds.length, modules };
}
