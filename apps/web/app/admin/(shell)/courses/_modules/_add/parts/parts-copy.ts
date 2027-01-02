import type { ApiFailure } from '../../../../../../_api/call';
import { LIMIT_COPY } from '../../editor-copy';

export const PARTS_COPY = {
  course: 'Course',
  copies: 'You add copies. The other course stays as it is.',
  live: 'This course is published. What you changed here is saved first, and learners see it all right away.',
  choose: 'Choose modules or lessons',
  loading: 'Loading the course.',
  failed: 'The course could not be loaded.',
  retry: 'Try again',
  empty: 'This course has no lessons yet.',
  hidden: 'Hidden from learners',
  wholeOnly: 'Works only as a whole course',
  lost: 'No answer came back, so the lessons may be in the course already. Close this and look before you add them again.',
  atTheEnd: 'At the end of the course',
  mixed: (module: string): string => `Modules at the end, lessons in ${module}`,
  only: (module: string): string => `In ${module}`,
} as const;

const SOURCE_CHANGED = 'Someone changed that course just now. Choose again.';
const OTHER = 'The lessons could not be added. Try again.';

const BY_CODE: Partial<Record<ApiFailure['code'], string>> = {
  modules_changed: 'Someone else changed this course just now. Look it over, then add again.',
  module_full: LIMIT_COPY.module,
  course_full: LIMIT_COPY.course,
  item_not_openable:
    'One of these lessons cannot be opened by learners, so nothing was added. Choose the others.',
  not_found: 'This module is no longer there. Close this and look at the course again.',
  unauthenticated: 'Your session has ended. Sign in again in another tab, then add again.',
  forbidden: 'You can no longer change this course. Your roles may have changed.',
};

/** What is in the way, by the place the API names. */
const BY_PATH: readonly (readonly [string, string])[] = [
  ['body.fromCourseId', 'That course is no longer there. Choose another one.'],
  ['body.fromRevision', SOURCE_CHANGED],
  ['body.moduleIds', LIMIT_COPY.modules],
  [
    'opensFor',
    'A lesson and its module open for different people, and the copy cannot keep both rules. Choose the whole module.',
  ],
  [
    'wasPublished',
    'Someone else published this course just now, so nothing was added. Load this page again.',
  ],
  ['modules', 'These lessons are all optional. Choose at least one that is required.'],
  ['durationSeconds', 'One of these videos has no length yet. Add it in the other course first.'],
  [
    'ordered_package_already_in_course',
    'A lesson of this SCORM package is in the course already, or was removed from it lately.',
  ],
];

/** Whether the other course is not what was shown, so what was ticked means nothing any more. */
export const isSourceChanged = ({ paths = [] }: ApiFailure): boolean =>
  paths.includes('body.fromRevision');

/** Why nothing was added. */
export const partsRefused = (failure: ApiFailure): string =>
  BY_PATH.find(([path]) => failure.paths?.includes(path))?.[1] ?? BY_CODE[failure.code] ?? OTHER;
