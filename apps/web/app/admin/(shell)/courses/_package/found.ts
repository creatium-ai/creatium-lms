import type { ItemPackage } from '@open-lms/contracts';
import type { CourseModules } from '../../../../_api/course-shape';

/** What is in the place of an upload, once it is known that someone else changed it. */
export type Found =
  /** Nobody has looked yet. */
  | { kind: 'changed' }
  | { kind: 'looking' }
  /** Null: it opens something that is no package. */
  | { kind: 'now'; package: ItemPackage | null }
  | { kind: 'gone' }
  | { kind: 'unread' };

/** The id of the package a lesson has, null for none. Undefined when an older API does not say. */
export const shownId = (item?: { package?: ItemPackage | null }): string | null | undefined =>
  item?.package === undefined ? undefined : (item.package?.id ?? null);

const isDivided = ({ modules }: CourseModules): boolean =>
  modules.some(({ title }) => title !== null);

/** The lesson of a course with this id. */
export const itemWith = (course: CourseModules | null, id: string) =>
  course?.modules.flatMap(({ items }) => items).find((one) => one.id === id);

/** `into`: a lesson, or a course that is one part, which has its lesson under its own id. */
export function foundIn(course: CourseModules | null, into: 'course' | 'item', id: string): Found {
  if (!course) {
    return { kind: 'unread' };
  }
  const item = itemWith(course, id);
  const isGone = into === 'course' ? isDivided(course) : !item;
  return isGone ? { kind: 'gone' } : { kind: 'now', package: item?.package ?? null };
}
