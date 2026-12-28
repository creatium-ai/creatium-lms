import type { RemovedItem } from '@open-lms/contracts';
import type { RemovedView } from './load';

/** The list goes from the lesson that was removed last to the first one, as the API sorts it. */
const isBelow = (lesson: RemovedItem, other: RemovedItem): boolean =>
  lesson.removal === other.removal ? lesson.id < other.id : lesson.removal < other.removal;

const notIn = (lessons: readonly RemovedItem[]) => {
  const ids = new Set(lessons.map(({ id }) => id));
  return ({ id }: RemovedItem): boolean => !ids.has(id);
};

/**
 * The first page was read again, such as after a lesson came back. It is right for as far as it
 * goes, and what is shown below its end stays.
 */
export function withFirstPage(shown: RemovedView, first: RemovedView): RemovedView {
  const last = first.lessons.at(-1);
  if (first.next === null || !last) {
    return first;
  }
  // Without a shared removal there may be a gap before the old list starts.
  const overlaps = first.lessons.some(({ id, removal }) =>
    shown.lessons.some((old) => old.id === id && old.removal === removal),
  );
  if (!overlaps) {
    return first;
  }
  const below = shown.lessons
    .filter((lesson) => isBelow(lesson, last))
    .filter(notIn(first.lessons));
  return below.length > 0 ? { lessons: [...first.lessons, ...below], next: shown.next } : first;
}

/** With the next page. The first one can have been read again meanwhile, and have some of it. */
export const withOlder = (shown: RemovedView, page: RemovedView): RemovedView =>
  shown.next === null
    ? shown
    : {
        lessons: [...shown.lessons, ...page.lessons.filter(notIn(shown.lessons))],
        next: page.next,
      };

export const withoutLesson = (shown: RemovedView, id: string): RemovedView => ({
  ...shown,
  lessons: shown.lessons.filter((lesson) => lesson.id !== id),
});
