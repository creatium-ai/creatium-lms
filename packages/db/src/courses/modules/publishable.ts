import { type CourseKindName } from '../content-values.js';
import { shownIn } from '../items/shown.js';

interface Holding {
  hidden?: boolean;
  items: readonly {
    optional?: boolean;
    hidden?: boolean;
    kind: CourseKindName;
    durationSeconds: number | null;
  }[];
}

export const canLaunchItem = (item: Holding['items'][number]): boolean =>
  item.kind !== 'video' || item.durationSeconds !== null;

/** Whether a course has lessons, and learners would see none of them. */
export const isAllHidden = (modules: readonly Holding[]): boolean =>
  modules.some(({ items }) => items.length > 0) && shownIn(modules).length === 0;

/**
 * A course needs at least one required lesson that learners see, and a known length for each video,
 * a hidden one too: its author can show it at any time.
 */
export function canBePublished(modules: readonly Holding[]): boolean {
  const items = modules.flatMap((module) => module.items);
  return shownIn(modules).some((item) => !item.optional) && items.every(canLaunchItem);
}
