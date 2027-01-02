import type { ReportCourse } from '@open-lms/contracts';
import type { Course, ShownContent, ShownKind } from '../../../../_api/course-shape';

/** Where a course stands, as the screens tell it. */
export type CourseState =
  | 'published'
  /** Has content that can be opened: can be published. */
  | 'ready'
  /** A video without its length: cannot be published until it has one. */
  | 'needs_length'
  /** A course with no content, as those from before courses had content. */
  | 'no_content';

/** Whether a course with these in it can be published, and if not, what is missing. */
export function stateOfContents(
  contents: readonly ShownContent[],
): Exclude<CourseState, 'published'> {
  if (contents.length === 0) {
    return 'no_content';
  }
  return contents.some((one) => one.kind === 'video' && one.durationSeconds === null)
    ? 'needs_length'
    : 'ready';
}

/**
 * Where a course stands. A course made of modules says only how many items it has, so a video
 * without its length shows only where `contents` are known too.
 */
export function stateOf(
  course: Pick<Course, 'published' | 'content' | 'moduleCounts'>,
  contents?: readonly ShownContent[],
): CourseState {
  if (course.published) {
    return 'published';
  }
  if (contents) {
    return stateOfContents(contents);
  }
  if (course.moduleCounts) {
    return course.moduleCounts.items > 0 ? 'ready' : 'no_content';
  }
  return stateOfContents(course.content === null ? [] : [course.content]);
}

export const canPublish = (state: CourseState): boolean => state === 'ready';

/** What the main button of a draft's last step does: `draft` leaves it as it is for now. */
export type MainStep = 'publish' | 'content' | 'draft';

const MAIN_STEP: Readonly<Record<CourseState, MainStep>> = {
  ready: 'publish',
  no_content: 'content',
  needs_length: 'draft',
  published: 'draft',
};

export const mainStepOf = (state: CourseState): MainStep => MAIN_STEP[state];

/** How many people are enrolled in a course now, and how many of them completed it. */
export type LearnerCounts = Pick<ReportCourse, 'learners' | 'completed'>;

/** What a course card shows. Nothing else about a course is sent to the browser for the list. */
export interface CourseCard {
  id: string;
  title: string;
  kind: ShownKind | null;
  /** How many modules it is made of. Left out for a course that is not divided. */
  modules?: number;
  state: CourseState;
  /** When it last changed. Null where the API does not say. */
  changed: string | null;
  /** The picture it has of its own. Null when it has none, or the API does not say. */
  thumbnailUrl: string | null;
  /** The picture chosen for it: a photo of ours, or an upload. */
  coverPhoto: string | null;
  coverVersion: string | null;
  /** Left out, or null, where they are not known: not everyone may read them. */
  counts?: LearnerCounts | null;
}

const DAY = { day: 'numeric', month: 'short', timeZone: 'UTC' } as const;
const DATE = new Intl.DateTimeFormat('en-GB', { ...DAY, year: 'numeric' });
const DATE_THIS_YEAR = new Intl.DateTimeFormat('en-GB', DAY);

/** A date people read, the same on the server and in the browser. */
export const readableDate = (iso: string): string => DATE.format(new Date(iso));

/** The same for a list, where many stand one under the other: no year when it is this one. */
export function briefDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const isThisYear = date.getUTCFullYear() === now.getUTCFullYear();
  return (isThisYear ? DATE_THIS_YEAR : DATE).format(date);
}

export const toCard = (course: Course): CourseCard => ({
  id: course.id,
  title: course.title,
  kind: course.content?.kind ?? null,
  modules: course.moduleCounts?.modules,
  state: stateOf(course),
  changed: course.updatedAt,
  thumbnailUrl: course.thumbnailUrl,
  coverPhoto: course.coverPhoto,
  coverVersion: course.coverVersion,
});

/** A course as a progress reader's list shows it: the API tells them no kind and no date. */
export const toReportCard = (course: ReportCourse): CourseCard => ({
  id: course.id,
  title: course.title,
  kind: null,
  state: course.published ? 'published' : 'ready',
  changed: null,
  thumbnailUrl: null,
  coverPhoto: course.coverPhoto,
  coverVersion: course.coverVersion,
});

/** The page that says a course is live. */
export const publishedPath = (id: string): string => `${coursePath(id)}/published`;

/** The page that changes a course's name and details. */
export const editPath = (id: string): string => `${coursePath(id)}/edit`;

/** The last step for a saved draft: the only place that publishes it. */
export const publishPath = (id: string): string => `${coursePath(id)}/publish`;

/** The page that changes what is in a course. */
export const contentPath = (id: string): string => `${coursePath(id)}/content`;

/** The course as its learners see it, also before it is published. Nothing is saved there. */
export const asLearnerPath = (id: string): string => `/courses/${encodeURIComponent(id)}/preview`;

/** The page that sets what a coach or roleplay may read about a learner. */
export const mayReadPath = (id: string): string => `${coursePath(id)}/may-read`;

/** The page that sets what a course asks once it is finished, and shows the answers. */
export const feedbackPath = (id: string): string => `${coursePath(id)}/feedback`;

export const coursePath = (id: string): string => `/admin/courses/${encodeURIComponent(id)}`;
/** The course as a file. No page: the browser saves it. */
/** The course with its people open, where requests to join are answered. */
export const peoplePath = (id: string): string => `${coursePath(id)}?tab=people`;

export const filePath = (id: string): string => `/admin-api/courses/${encodeURIComponent(id)}/file`;
/** Back on the page of the course, with the reason why there is no file. */
export const notDownloadedPath = (id: string, code: string): string =>
  `${coursePath(id)}?download=${encodeURIComponent(code)}`;

/**
 * The page learners open the course on. Where a company has its own address, the link has it too,
 * so that sign-in shows its look.
 */
export const learnerPath = (id: string, address: string | null = null): string =>
  `${address === null ? '' : `/${address}`}/courses/${encodeURIComponent(id)}`;
