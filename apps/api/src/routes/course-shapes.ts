import { z } from 'zod';
import {
  type AttemptProgress,
  type Course,
  type CourseContentInput,
  type MyCourse,
} from '@open-lms/contracts';
import {
  type AttemptState,
  type CourseContentValues,
  type CourseRow,
  type ModuleTotals,
  type MyCourse as MyCourseRow,
  type NamedItem,
  type VideoRow,
} from '@open-lms/db';
import { toAccessDay, toByHand, toPathDay } from './course-days.js';
import { toLessonSettings, withoutLayout } from './lesson-settings.js';
import { ApiError } from '../errors.js';
import { toContent } from './shown-content.js';

export { toContent };

export const noSuchCourse = (): ApiError => new ApiError('not_found', 'There is no such course');

/** An item that learners cannot open yet: its course cannot be published with it. */
const inTheWay = ({ id, title }: NamedItem, message: string): ApiError =>
  new ApiError(
    'item_not_openable',
    message,
    id === undefined ? undefined : [{ path: id, message: title }],
  );

export const notOpenable = (item: NamedItem): ApiError =>
  inTheWay(
    item,
    `"${item.title}" cannot be opened as part of a course with modules yet, so nobody could finish it`,
  );

/** The tool was removed while the course was deleted. */
export const toolRemoved = (item: NamedItem): ApiError =>
  inTheWay(
    item,
    `The outside tool of "${item.title}" was removed, so nobody could finish this course`,
  );

export const iso = (time: Date): string => time.toISOString();
export const isoOrNull = (time: Date | null): string | null => (time === null ? null : iso(time));

export function toContentValues(content: CourseContentInput): CourseContentValues {
  if (content.kind === 'link') {
    return { kind: 'link', contentUrl: content.url, completionRule: content.completionRule };
  }
  if (content.kind === 'lti') {
    return {
      kind: 'lti',
      contentUrl: content.url ?? '',
      completionRule: 'tool_reports',
      ltiToolId: content.toolId,
      ...(content.choiceId && { choiceId: content.choiceId }),
    };
  }
  return {
    kind: 'video',
    contentUrl: content.url,
    completionRule: 'watched_share',
    completionPercent: content.completionPercent,
    durationSeconds: content.durationSeconds,
  };
}

export function toCourse(
  course: CourseRow,
  file: VideoRow | undefined,
  moduleCounts?: ModuleTotals,
): Course {
  return {
    id: course.id,
    title: course.title,
    description: course.description,
    objectives: course.objectives,
    category: course.category,
    published: course.published,
    content: toContent(course, file),
    ...toLessonSettings(course, moduleCounts),
    thumbnailUrl: course.thumbnailUrl,
    coverPhoto: course.coverPhoto,
    coverVersion: course.coverVersion,
    createdAt: iso(course.createdAt),
    updatedAt: iso(course.updatedAt),
  };
}

export function toAttemptProgress(attempt: AttemptState): AttemptProgress {
  return {
    attemptId: attempt.id,
    progress: attempt.progress,
    timeSpentSeconds: attempt.timeSpentSeconds,
    ...{ startedAt: iso(attempt.startedAt), lastActivityAt: iso(attempt.lastActivityAt) },
    completedAt: isoOrNull(attempt.completedAt),
    ...(attempt.unopened && { unopened: attempt.unopened }),
  };
}

export const toAttemptProgressOrNull = (attempt: AttemptState | null): AttemptProgress | null =>
  attempt === null ? null : toAttemptProgress(attempt);

export function toMyCourse(item: MyCourseRow): MyCourse {
  const { state, countedAs, available, course } = item;
  return {
    enrolmentId: item.enrolmentId,
    enrolledAt: iso(item.enrolledAt),
    completedAt: isoOrNull(item.completedAt),
    ...toByHand(item),
    dueAt: isoOrNull(item.dueAt),
    ...toPathDay(item),
    ...toAccessDay(item),
    ...{ state, countedAs, available, course: withoutLayout(course) },
    ...(item.renewing ? { renewing: true } : {}),
    attempt: toAttemptProgressOrNull(item.attempt),
    ...(item.itemCounts ? { itemCounts: item.itemCounts } : {}),
    ...(item.groups ? { groups: item.groups } : {}),
  };
}

/** Where a page of the course list starts: the last title, as the database lower-cased it. */
export const CourseListKey = z.strictObject({
  title: z
    .string()
    .max(1000)
    .refine((title) => !title.includes('\u0000')),
  id: z.guid(),
});

const MICROSECOND_TIME = /^(19|2\d)\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;

// A time the database will also accept: 30 February passes the pattern but is not a date.
function isRealTime(text: string): boolean {
  const time = new Date(text);
  return !Number.isNaN(time.getTime()) && time.toISOString().slice(0, 23) === text.slice(0, 23);
}

/** Where a page of enrolments starts: the last enrolment's time, to the microsecond, and id. */
export const EnrolmentListKey = z.strictObject({
  at: z.string().regex(MICROSECOND_TIME).refine(isRealTime),
  id: z.guid(),
});

/** The learner list preserves the clock of its first page. Older cursors may omit it or the late rank. */
export const MyCoursesListKey = EnrolmentListKey.extend({
  late: z.boolean().default(false),
  asOf: EnrolmentListKey.shape.at.optional(),
});
