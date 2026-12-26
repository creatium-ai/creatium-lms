import { z } from 'zod';
import {
  type AttemptProgress,
  type Course,
  type CourseContent,
  type CourseContentInput,
  type MyCourse,
  type VideoFile,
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
import { toAccessDay, toPathDay } from './course-days.js';
import { toLessonFile } from '../lesson-files/shape.js';
import { toLinkShown } from './link-shown.js';
import { ApiError } from '../errors.js';

export const noSuchCourse = (): ApiError => new ApiError('not_found', 'There is no such course');

/** An item that learners cannot open yet: its course cannot be published with it. */
export const notOpenable = ({ id, title }: NamedItem): ApiError =>
  new ApiError(
    'item_not_openable',
    `"${title}" cannot be opened as part of a course with modules yet, so nobody could finish it`,
    id === undefined ? undefined : [{ path: id, message: title }],
  );

const iso = (time: Date): string => time.toISOString();
const isoOrNull = (time: Date | null): string | null => (time === null ? null : iso(time));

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
  LinkShown & { pageId?: string | null; fileId?: string | null };

const toolContent = (toolId: string | null | undefined, url: string): CourseContent | null =>
  toolId ? { kind: 'lti', toolId, url } : null;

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
    return toolContent(course.ltiToolId, url);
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

// Only a ready file is ever a course's, and a ready row has all of these.
const toFile = (video: VideoRow): VideoFile => ({
  videoId: video.id,
  fileName: video.fileName,
  byteSize: video.byteSize,
  contentType: video.contentType as VideoFile['contentType'],
  durationSeconds: video.durationSeconds as number,
  uploadedAt: iso(video.readyAt as Date),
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
  if (course.kind === 'scorm' || course.kind === 'cmi5') {
    return { kind: course.kind };
  }
  if (course.kind === 'page' || course.kind === 'file') {
    return readContent(course, lessonFile);
  }
  if (course.kind === 'video') {
    return {
      kind: 'video',
      url: course.contentUrl,
      file: file ? toFile(file) : null,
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
    dueAt: isoOrNull(item.dueAt),
    ...toPathDay(item),
    ...toAccessDay(item),
    state: item.state,
    available: item.available,
    course: item.course,
    attempt: toAttemptProgressOrNull(item.attempt),
    ...(item.itemCounts ? { itemCounts: item.itemCounts } : {}),
  };
}

export { iso, isoOrNull };

/** A due date later than now is all a person or a rule can be given. */
export const duePassed = (): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    { path: 'body.due.at', message: 'The due date has to be later than now' },
  ]);

/** `whose` begins the sentence, as "This person’s due date". */
export const dueMoved = (whose = 'This due date'): ApiError =>
  new ApiError('conflict', `${whose} was changed meanwhile. Look at it again.`, [
    { path: 'body.dueWas', message: 'This is not the due date any more' },
  ]);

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

/** The same for the person's own courses. A cursor from before late ones came first has no `late`. */
export const MyCoursesListKey = EnrolmentListKey.extend({ late: z.boolean().default(false) });
