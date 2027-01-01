import { z } from 'zod';
import {
  type AttemptProgress,
  type Course,
  type CourseContent,
  type CourseContentInput,
  type MyCourse,
} from '@open-lms/contracts';
import {
  type AttemptState,
  type CourseContentValues,
  type CourseRow,
  type LessonFileRow,
  type LinkShown,
  type ModuleTotals,
  type MyCourse as MyCourseRow,
  type NamedItem,
  type VideoRow,
} from '@open-lms/db';
import { toAccessDay, toByHand, toPathDay } from './course-days.js';
import { toLessonFile } from '../lesson-files/shape.js';
import { toVideoFile } from '../videos/shape.js';
import { isPageBeside, toLinkShown, toolContent } from './link-shown.js';
import { ApiError } from '../errors.js';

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

type ContentColumns = Pick<
  CourseRow,
  | 'kind'
  | 'contentUrl'
  | 'completionRule'
  | 'completionPercent'
  | 'durationSeconds'
  | 'launchTargetId'
> &
  // An item of a course, or of the library, has none.
  Partial<Pick<CourseRow, 'ltiToolId'>> &
  // Only a link that is an item has these.
  LinkShown & { pageId?: string | null; fileId?: string | null; skillIds?: string[] };

const launchedContent = (
  kind: 'coach' | 'roleplay',
  targetId: string | null,
  url: string,
): CourseContent | null => (targetId === null ? null : { kind, url, targetId });

function contentAt(
  url: string,
  kind: 'link' | 'coach' | 'roleplay' | 'lti',
  course: ContentColumns,
): CourseContent | null {
  if (kind === 'lti') {
    return toolContent(course, url);
  }
  if (kind !== 'link') {
    return launchedContent(kind, course.launchTargetId, url);
  }
  const completionRule = course.completionRule === 'on_open' ? 'on_open' : 'on_confirm';
  return {
    kind,
    url,
    completionRule,
    ...toLinkShown(course),
  };
}

/** A package that is done when it is opened is a content package: nothing in it reports. */
export const packageContent = <Kind extends 'scorm' | 'cmi5' | 'session'>(
  kind: Kind,
  { pageId, completionRule }: Pick<ContentColumns, 'pageId' | 'completionRule'>,
) => ({
  kind,
  ...(pageId && { pageId }),
  ...(kind === 'scorm' && completionRule === 'on_open' && { untracked: true as const }),
});

/** What is only there to be read: a page written here, or an uploaded file. */
function readContent({ kind, pageId }: ContentColumns, file?: LessonFileRow): CourseContent | null {
  if (kind === 'page') {
    return pageId ? { kind, pageId } : null;
  }
  return file ? { kind: 'file', file: toLessonFile(file) } : null;
}

/**
 * What a course, or an item of one, plays. `file` is its uploaded video, when it has one, and
 * `lessonFile` the PDF, Word file or slide deck that it is.
 */
export function toContent(
  course: ContentColumns,
  file?: VideoRow,
  lessonFile?: LessonFileRow,
): CourseContent | null {
  if (isPageBeside(course.kind)) {
    return packageContent(course.kind, course);
  }
  if (course.kind === 'page' || course.kind === 'file') {
    return readContent(course, lessonFile);
  }
  if (course.kind === 'video') {
    return {
      kind: 'video',
      url: course.contentUrl,
      file: file ? toVideoFile(file) : null,
      durationSeconds: course.durationSeconds,
      completionPercent: course.completionPercent as number,
    };
  }
  return course.kind === null || course.contentUrl === null
    ? null
    : contentAt(course.contentUrl, course.kind, course);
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
    ...(moduleCounts ? { moduleCounts } : {}),
    inOrder: course.inOrder,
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
    startedAt: iso(attempt.startedAt),
    lastActivityAt: iso(attempt.lastActivityAt),
    completedAt: isoOrNull(attempt.completedAt),
  };
}

export const toAttemptProgressOrNull = (attempt: AttemptState | null): AttemptProgress | null =>
  attempt === null ? null : toAttemptProgress(attempt);

export function toMyCourse(item: MyCourseRow): MyCourse {
  return {
    enrolmentId: item.enrolmentId,
    enrolledAt: iso(item.enrolledAt),
    completedAt: isoOrNull(item.completedAt),
    ...toByHand(item),
    dueAt: isoOrNull(item.dueAt),
    ...toPathDay(item),
    ...toAccessDay(item),
    ...{ state: item.state, countedAs: item.countedAs },
    ...(item.renewing ? { renewing: true } : {}),
    available: item.available,
    course: item.course,
    attempt: toAttemptProgressOrNull(item.attempt),
    ...(item.itemCounts ? { itemCounts: item.itemCounts } : {}),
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
