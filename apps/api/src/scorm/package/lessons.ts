import { type LessonGroup } from '@open-lms/db';
import { type scorm } from '@open-lms/standards';

/** What both SCORM versions say about an item. */
export interface Item {
  identifier: string;
  title: string;
  scormType: scorm.ScormType | null;
  launchHref: string | null;
}

export type Tree<T> = Item & { children: readonly T[] };
export type Sco<T> = T & { launchHref: string };

const isSco = <T extends Item>(item: T): item is Sco<T> =>
  item.scormType === 'sco' && item.launchHref !== null;

/** An item and everything below it, in document order. */
export const withAllBelow = <T extends Tree<T>>(item: T): T[] => [
  item,
  ...item.children.flatMap((below) => withAllBelow(below)),
];

/**
 * The SCOs of a package as the modules they become. Those at the top go together, and so does
 * everything in one folder at the top. Loose ones after a folder are called what the package is.
 */
export function lessonGroups<T extends Tree<T>>(organization: {
  title: string;
  items: readonly T[];
}): LessonGroup<Sco<T>>[] {
  const groups: LessonGroup<Sco<T>>[] = [];
  let loose: LessonGroup<Sco<T>> | undefined;
  for (const item of organization.items) {
    const lessons = withAllBelow(item).filter(isSco);
    if (lessons.length === 0) {
      continue;
    }
    if (item.children.length > 0) {
      groups.push({ title: item.title || organization.title, lessons });
      loose = undefined;
      continue;
    }
    if (!loose) {
      loose = { title: groups.length === 0 ? null : organization.title, lessons: [] };
      groups.push(loose);
    }
    loose.lessons.push(...lessons);
  }
  return groups;
}
