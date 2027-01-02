import { DELETED_COURSE_DAYS, type RestoredCourse } from '@open-lms/contracts';
import type { Failure } from '../_actions/outcome';
import { failureText } from '../_copy/reasons';
import { nameOf } from '../_modules/draft';

export const DELETED_TITLE = 'Deleted courses';

export const DELETED_COPY = {
  title: DELETED_TITLE,
  intro: `A deleted course is kept for ${DELETED_COURSE_DAYS} days with everything in it. Its files count towards your storage until it is gone for good.`,
  back: 'Back to courses',
  search: 'Search deleted courses by title',
  searchHint: 'Search deleted courses',
  region: 'Deleted courses',
  pages: 'Pages of deleted courses',
  /** What the list holds, in the words for why it could not be loaded. */
  rows: 'deleted courses',
  restore: 'Restore',
  deleteNow: 'Delete now',
  deletedOn: 'Deleted',
  keptUntil: 'Kept until',
  loading: 'Loading deleted courses.',
  emptyTitle: 'No deleted courses',
  emptyBody: `A course you delete is kept here for ${DELETED_COURSE_DAYS} days, and you can restore it.`,
  noMatchTitle: 'No deleted course matches',
  noMatchBody: 'Try other words, or clear the search.',
  clear: 'Clear search',
  recovered: 'That page of the list no longer exists, so this is the first page.',
  refusedSearch:
    'That search is too long, so every deleted course is shown. Search with up to 100 characters.',
  forGoodTitle: (course: string): string => `Delete ${course} for good?`,
  forGoodBody:
    'Its modules, lessons and files go with it. This cannot be undone. Files it shares with other courses stay. So do the automatic course files the LMS made of it, if there are any: they are in Settings > Course backups.',
  open: 'Open the course',
  /** After the message that the storage is full. */
  seeDeleted: 'See deleted courses',
} as const;

export const restoreLabel = (course: string): string => `Restore ${course}`;
/** Starts with the words on the button, so it can be pressed by voice. */
export const deleteNowLabel = (course: string): string => `Delete now: ${course}`;
export const countText = (count: number): string =>
  count === 1 ? '1 deleted course on this page' : `${count} deleted courses on this page`;

const counted = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`;

const HAD_THEM =
  'If it was assigned to a group, a team or everyone, or was part of a learning path, set that up again.';

/** What did not come back with it. The audit log may no longer know. */
function lostText(lost: RestoredCourse['lost']): string | null {
  if (!lost) {
    return HAD_THEM;
  }
  const { enrolmentRules, learningPaths } = lost;
  const parts = [
    enrolmentRules > 0 ? counted(enrolmentRules, 'assignment') : null,
    learningPaths > 0 ? `its place in ${counted(learningPaths, 'learning path')}` : null,
  ].filter((part) => part !== null);
  return parts.length === 0
    ? null
    : `It lost ${parts.join(' and ')}: set that up again when it is ready.`;
}

const NO_TOOL = 'Its outside tool was removed, so it is empty: add content before you publish it.';

/** The lessons that opened a tool that is gone, by name while there are few. */
function lessonsText(lessons: RestoredCourse['lessonsWithoutTool']): string | null {
  if (!lessons) {
    return null;
  }
  const { titles, count } = lessons;
  const more = count - titles.length;
  const names = titles.map((title) => `“${nameOf({ title })}”`);
  const parts = more > 0 ? [...names, counted(more, 'more lesson')] : names;
  const all = [parts.slice(0, -1).join(', '), ...parts.slice(-1)].filter(Boolean).join(' and ');
  const another = count === 1 ? 'another one' : 'another one for each';
  return `The outside tool of ${all} was removed. Choose ${another} before you publish the course.`;
}

export const restoredText = (
  course: string,
  { lost, toolRemoved, lessonsWithoutTool }: Omit<RestoredCourse, 'course'>,
): string =>
  [
    `“${course}” is back as a draft.`,
    toolRemoved ? NO_TOOL : null,
    lessonsText(lessonsWithoutTool),
    lostText(lost),
  ]
    .filter((part) => part !== null)
    .join(' ');

export const goneText = (course: string): string => `“${course}” is deleted for good.`;

/** Nobody saw what is in it now, so it is not deleted for good before someone looked. */
export const deletedAgainText = (course: string): string =>
  `“${course}” was restored and deleted again since you opened this list, so it was not deleted for good. It may have changed. Look at it again first.`;

/** The list is read again with this answer, so it stands there as it is now. */
export const notRestoredText = (course: string): string =>
  `“${course}” was not restored. It was restored and deleted again since you opened this list, so it may have changed.`;

const ENROLLED_SINCE =
  'Someone was enrolled in this course after it was deleted, so it cannot be deleted for good. Restore it instead.';

/** Why nothing changed. A course that is not there was restored, or is gone, meanwhile. */
export const notDoneText = (failure: Failure): string =>
  failure.kind === 'gone'
    ? 'This course is no longer here. Someone may have restored it, or it is gone for good.'
    : failureText(failure, ENROLLED_SINCE);
