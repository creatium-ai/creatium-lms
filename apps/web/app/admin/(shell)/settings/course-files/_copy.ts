import {
  MAX_BACKUPS_KEPT,
  type CourseBackupSettings,
  type CourseBackupSettingsBody,
} from '@open-lms/contracts';
import { answerOf } from '../../courses/_package/refusals';

export const FACT =
  'The LMS can keep a file of each course by itself. Learners, their progress and their scores are never in it.';

export const SETTINGS = {
  title: 'Automatic files',
  how: 'How often a file of each course is made',
  keep: 'Files to keep of each course',
  replaced:
    'When a course has this many, its next file replaces the oldest automatic one. Files you downloaded yourself are never touched.',
  storage:
    'The files count toward your storage. A course that did not change gets no second file. Turning this off keeps the files that are there.',
  save: 'Save changes',
  saving: 'Saving…',
  saved: 'Saved.',
  unavailable:
    'This server has no place to keep files. Ask the person who runs the LMS to set up file storage.',
  next: 'Next files:',
} as const;

export type Every = NonNullable<CourseBackupSettingsBody['every']>;
export const OFTEN = [
  { value: 'off', label: 'Off' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
] as const;
export type Often = (typeof OFTEN)[number]['value'];
export const DEFAULT_KEEP = 4;

const counted = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`;
export const KEEPS = Array.from({ length: MAX_BACKUPS_KEPT }, (_, at) => ({
  value: String(at + 1),
  label: counted(at + 1, 'file'),
}));

/** Fewer than before: what is over the number does not go at once. */
export const FEWER =
  'The files over this number stay until the course gets its next file. Then the oldest ones go.';

export const waitingText = (count: number): string =>
  `${counted(count, 'course')} still ${count === 1 ? 'waits' : 'wait'} for a file. They are made one after the other.`;

type NotMade = CourseBackupSettings['notMade'];
const WHY: Readonly<Record<NotMade['first'][number]['why'], string>> = {
  too_large: 'larger than one file can be (512 MB)',
  no_room: 'your storage is full',
  failed: 'something went wrong, and it is tried again',
};
export const notMadeTitle = (count: number): string =>
  `${counted(count, 'course')} got no new file this time:`;
export const notMadeLine = ({ title, why }: NotMade['first'][number]): string =>
  `${title}: ${WHY[why]}`;
export const moreText = (count: number): string => `and ${counted(count, 'more course')}`;

export const LIST = {
  region: 'Automatic course files',
  rows: 'course files',
  search: 'Search course files by course',
  searchHint: 'Search by course',
  pages: 'Pages of course files',
  loading: 'Loading course files.',
  emptyTitle: 'No files yet',
  emptyBody: 'Files show up here once the LMS has made them.',
  noMatchTitle: 'No file matches',
  noMatchBody: 'Try other words, or clear the search.',
  clear: 'Clear search',
  recovered: 'That page of the list no longer exists, so this is the first page.',
  refusedSearch:
    'That search is too long, so every file is shown. Search with up to 100 characters.',
  download: 'Download',
  restore: 'Restore',
  delete: 'Delete',
  courseGone: 'The course was deleted for good',
} as const;
export const countText = (count: number): string => `${counted(count, 'file')} on this page`;
/** Each starts with the word on its button, so it can be pressed by voice. */
export const downloadLabel = (course: string, day: string): string => `Download ${course}, ${day}`;
export const restoreLabel = (course: string, day: string): string => `Restore ${course}, ${day}`;

export const deleteLabel = (course: string, day: string): string => `Delete ${course}, ${day}`;

export const DELETE = {
  title: (course: string): string => `Delete this file of “${course}”?`,
  body: 'This cannot be undone. Only this file goes: the course and its other files stay.',
  confirm: 'Delete',
} as const;
export const deletedText = (course: string): string => `The file of “${course}” is deleted.`;

export const RESTORE = {
  title: (course: string): string => `Restore “${course}” as a new draft?`,
  body: 'You get a new course with what was in the file. No other course changes, and nobody is enrolled in the new one. A large course can take a few minutes: keep this page open.',
  confirm: 'Restore',
  open: 'Open the course',
} as const;
export const restoredText = (course: string): string => `“${course}” is there as a new draft.`;
export const AGAIN_TEXT = 'This file made a course already, and it is published by now.';

const NO_MORE = 'This file is not here any more. A newer one may have replaced it.';
const ROLES = 'Your roles may have changed.';
const NO_FILES =
  'The files cannot be reached, because uploads are not set up on this LMS any more.';
const NOT_DOWNLOADED: Readonly<Record<string, string>> = {
  not_found: NO_MORE,
  forbidden: `You can no longer download courses. ${ROLES}`,
  too_many_requests:
    'Two of your downloads are still running. Wait until one is done, then try again.',
  content_unavailable: NO_FILES,
};
export const notDownloaded = (code: string): string =>
  (Object.hasOwn(NOT_DOWNLOADED, code) ? NOT_DOWNLOADED[code] : undefined) ??
  'The file could not be downloaded. Try again in a moment.';

const NOT_DELETED: Readonly<Record<string, string>> = {
  not_found: NO_MORE,
  forbidden: `You can no longer delete these files. ${ROLES}`,
  unreachable:
    'No clear answer came back, so the file may be gone already. Reload the page to see.',
};
export const notDeleted = (code: string): string =>
  (Object.hasOwn(NOT_DELETED, code) ? NOT_DELETED[code] : undefined) ??
  'The file was not deleted. Try again in a moment.';

const NO_CLEAR_ANSWER =
  'No clear answer came back, so the course may be there already. Look in Courses, or restore the same file again on this page: you do not get the course twice.';
const TOO_MUCH =
  'This LMS does not take all of what is in the file any more, so no course was made.';
const NOT_RESTORED: Readonly<Record<string, string>> = {
  not_found: NO_MORE,
  forbidden: `You can no longer make courses. ${ROLES}`,
  content_unavailable: NO_FILES,
  too_many_requests: 'Other files are being read right now. Try again in a few minutes.',
  package_refused: TOO_MUCH,
  payload_too_large: TOO_MUCH,
  conflict: 'The course this made before was deleted since. Restore the file again for a new one.',
  unreachable: NO_CLEAR_ANSWER,
  unexpected: NO_CLEAR_ANSWER,
  internal: NO_CLEAR_ANSWER,
};
/** Why no course was made, in words of our own. */
export const notRestored = (code: string, limit?: number): string =>
  (Object.hasOwn(NOT_RESTORED, code) ? NOT_RESTORED[code] : undefined) ?? answerOf(code, limit);
