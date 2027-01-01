import { type Transaction } from '../audit.js';
import { isLaunchable, type CourseContentValues, type CourseRow } from './content-values.js';
import { isCourseStarted } from './started.js';

export type ContentRefusal = 'kind_in_use' | 'not_launchable' | 'no_file' | 'has_modules';

type CurrentCourse = Pick<
  CourseRow,
  'kind' | 'completionRule' | 'published' | 'hasModules' | 'videoId'
>;

/** SCORM and a content package are one kind, and who started one is not done as the other says. */
const isOtherKind = (current: CurrentCourse, { kind, completionRule }: CourseContentValues) =>
  current.kind !== null &&
  (current.kind !== kind || (kind === 'scorm' && current.completionRule !== completionRule));

/** Why a course cannot have this content now. The caller holds the course. */
export async function contentRefused(
  tx: Transaction,
  id: string,
  current: CurrentCourse,
  content: CourseContentValues,
): Promise<ContentRefusal | undefined> {
  if (current.hasModules) {
    return 'has_modules';
  }
  if (content.contentUrl === undefined && current.videoId === null) {
    return 'no_file';
  }
  if (current.published && !isLaunchable(content)) {
    return 'not_launchable';
  }
  return isOtherKind(current, content) && (await isCourseStarted(tx, id))
    ? 'kind_in_use'
    : undefined;
}
