import { LEARNING_LOG_KINDS, type LearningLogKind } from '@open-lms/contracts';

export const TITLE = 'Learning log';
export const INTRO = 'What people did in their courses. Never their answers or notes.';
export const CAPTION = 'Learning steps';
export const ANALYTICS = 'Analytics';

export const PERSON_LABEL = 'Person';
export const ALL_PEOPLE = 'All people';
export const COURSE_LABEL = 'Course';
export const ALL_COURSES = 'All courses';
export const FIND_COURSE = 'Find a course';
export const COURSES_FAILED = 'Courses could not be searched just now. Try again.';
/** Nothing on the page names the course in the address. */
export const SOME_COURSE = 'Selected course';
export const KIND_LABEL = 'What they did';
export const ALL_KINDS = 'All steps';
const KINDS: Readonly<Record<LearningLogKind, string>> = {
  started: 'Started',
  continued: 'Came back',
  lesson_completed: 'Completed a lesson',
  course_completed: 'Completed a course',
};
export const KIND_OPTIONS = LEARNING_LOG_KINDS.map((kind) => ({ value: kind, label: KINDS[kind] }));

export const CLEAR = 'Clear filters';
export const PAGES = 'Pages of the learning log';
export const LOADING = 'Loading steps.';
export const RECOVERED = 'That page link no longer works, so this is the first page.';
export const countText = (count: number): string =>
  count === 1 ? '1 step on this page' : `${count} steps on this page`;
export const shownText = (count: number): string =>
  count === 1 ? '1 step shown.' : `${count} steps shown.`;

export const EMPTY = {
  filtered: { title: 'No steps match', body: 'Try a longer time, or clear a filter.' },
  past: { title: 'No older steps', body: 'This page is past the end of the log.' },
  none: {
    title: 'Nothing here yet',
    body: 'When people start and complete lessons, each step is listed here.',
  },
} as const;

export const TOO_BROAD_BODY =
  'It was stopped so the log stays fast for everyone. Choose one person, one course or a shorter time.';
