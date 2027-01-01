import {
  MAX_COURSE_ITEMS,
  MAX_MODULE_ITEMS,
  REMOVED_ITEM_DAYS,
  type RemovedItem,
} from '@open-lms/contracts';
import type { Failure } from '../_actions/outcome';
import { failureText } from '../_copy/reasons';
import type { InTheWay, RestoreLessonResult } from './change';
import type { PageResult } from './load';

export const REMOVED_TITLE = 'Removed lessons';

export const REMOVED_COPY = {
  title: REMOVED_TITLE,
  unavailable: 'Removed lessons could not be read. Reload the course to try again.',
  lead: `A lesson you remove is kept for ${REMOVED_ITEM_DAYS} days. Restored, it goes to the end of the last module.`,
  restore: 'Restore',
  restorePublished: 'Restore to published course',
  published: 'Learners see a restored lesson right away, unless it is hidden.',
  removed: 'Removed',
  keptUntil: 'Kept until',
  started: 'What people did in it comes back too.',
  none: 'There is nothing to restore in this course now.',
  session:
    'Dates it had to come were canceled, and its people were told. Add new dates under Classroom sessions.',
  more: 'Show more',
  again: 'Try again',
  done: 'Done',
} as const;

export const restoreLessonLabel = (lesson: string, isLive: boolean): string =>
  isLive ? `${REMOVED_COPY.restorePublished}: ${lesson}` : `${REMOVED_COPY.restore} ${lesson}`;

/** For a screen reader, which is not told that a list grew. */
export const shownText = (count: number, loading: boolean): string =>
  loading ? 'Loading older lessons.' : `${count} ${count === 1 ? 'lesson' : 'lessons'} shown.`;

/** Reading changes nothing, so nothing is said to be lost. */
const listFailed = (failure: Failure, lessons: string): string =>
  failure.kind === 'unreachable'
    ? `The ${lessons} could not be loaded. Check your connection, then try again.`
    : failureText(failure, CONFLICT);
export const olderFailed = (failure: Failure): string => listFailed(failure, 'older lessons');

const IN_THE_WAY: Readonly<Record<InTheWay, string>> = {
  module_full: `The last module already has ${MAX_MODULE_ITEMS} lessons, the most it can hold. Add a module after it, then restore this lesson.`,
  course_full: `This course already has ${MAX_COURSE_ITEMS} lessons, the most it can hold. Remove one first.`,
  only_optional:
    'It is optional, and a course needs at least one required lesson. Add or restore a required one first.',
  no_length:
    'This course is published, and the length of this video is not known. Unpublish the course, restore the lesson, then give its length.',
  not_openable:
    'This course is published, and people could not open this lesson: its outside tool may have been removed. Unpublish the course, restore the lesson, then change it.',
};

const CONFLICT = 'This lesson does not fit in the course as it is now. Reload to see the course.';

const isBack = (lesson: string, module: string): string =>
  `“${lesson}” is back${module ? `, at the end of “${module}”` : ''}.`;

const listNow = (list: PageResult): string =>
  list.kind === 'read' ? 'The list is up to date now.' : listFailed(list, 'removed lessons');

/** What came of it, in a few sentences. */
export function answerText(
  lesson: string,
  result: RestoreLessonResult,
  kind?: RemovedItem['kind'],
): string {
  switch (result.kind) {
    case 'restored':
      return kind === 'session'
        ? `${isBack(lesson, result.module)} ${REMOVED_COPY.session}`
        : isBack(lesson, result.module);
    case 'in_the_way':
      return `“${lesson}” was not restored. ${IN_THE_WAY[result.why]}`;
    case 'restore_needs_confirmation':
      return `“${lesson}” was not restored. This course was published. Choose Restore to published course to bring the lesson back there. ${listNow(result.list)}`;
    case 'removed_again':
      return `“${lesson}” was not restored. It was restored and removed again since you opened this list, so it may have changed. ${listNow(result.list)}`;
    case 'gone':
      return `“${lesson}” is no longer here. Someone may have restored it, or it is gone for good.`;
    default:
      return failureText(result, CONFLICT);
  }
}
