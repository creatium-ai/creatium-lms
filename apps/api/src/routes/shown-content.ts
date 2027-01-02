import { type CourseContent } from '@open-lms/contracts';
import {
  type CourseRow,
  type ItemGroups,
  type LessonFileRow,
  type LinkShown,
  type QuestionSet,
  type VideoRow,
} from '@open-lms/db';
import { toLessonFile } from '../lesson-files/shape.js';
import { toVideoFile } from '../videos/shape.js';
import { toCollection, toLessonGroups } from './collection-values.js';
import { isPageBeside, packageContent, toLinkShown, toolContent } from './link-shown.js';
import { toQuestionSet } from './question-set-values.js';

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
  LinkShown &
  ItemGroups & {
    pageId?: string | null;
    fileId?: string | null;
    collection?: string | null;
    skillIds?: string[];
    questionSet?: QuestionSet | null;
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

const NO_ADDRESS = ['page', 'file', 'questions', 'collection'] as const;
const hasNoAddress = (kind: CourseRow['kind']): kind is (typeof NO_ADDRESS)[number] =>
  NO_ADDRESS.some((one) => one === kind);

/** What has no address: a page or a form written here, questions of the bank, or an uploaded file. */
function ownContent(course: ContentColumns, file?: LessonFileRow): CourseContent | null {
  const { kind, pageId } = course;
  if (kind === 'questions') {
    return toQuestionSet(course.questionSet);
  }
  if (kind === 'collection') {
    const form = toCollection(course.collection);
    return form && { ...form, ...toLessonGroups(course) };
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
  if (isPageBeside(course.kind)) {
    return packageContent(course.kind, course);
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
