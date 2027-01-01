import { type CourseContent } from '@open-lms/contracts';
import {
  type CourseRow,
  type LessonFileRow,
  type LinkShown,
  type PeerReviewJson,
  type PollJson,
  type VideoRow,
} from '@open-lms/db';
import { toLessonFile } from '../lesson-files/shape.js';
import { toVideoFile } from '../videos/shape.js';
import { toAssignment } from './assignment-values.js';
import { toLinkShown, toolContent } from './link-shown.js';
import { toPollContent } from './poll-values.js';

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
  LinkShown & {
    pageId?: string | null;
    fileId?: string | null;
    skillIds?: string[];
    instructions?: string | null;
    handInWays?: string | null;
    peerReview?: PeerReviewJson | null;
    poll?: PollJson | null;
  };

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

const NO_ADDRESS = ['page', 'file', 'assignment', 'poll'] as const;
const hasNoAddress = (kind: CourseRow['kind']): kind is (typeof NO_ADDRESS)[number] =>
  NO_ADDRESS.some((one) => one === kind);

/** What has no address: a page, an assignment or a poll written here, or an uploaded file. */
function ownContent(course: ContentColumns, file?: LessonFileRow): CourseContent | null {
  const { kind, pageId, poll } = course;
  if (kind === 'poll') {
    return poll ? toPollContent(poll) : null;
  }
  if (kind === 'assignment') {
    return toAssignment(course);
  }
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
    return { kind: course.kind, ...(course.pageId && { pageId: course.pageId }) };
  }
  if (hasNoAddress(course.kind)) {
    return ownContent(course, lessonFile);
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
