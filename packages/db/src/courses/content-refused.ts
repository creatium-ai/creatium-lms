import { type Transaction } from '../audit.js';
import { isLaunchable, type CourseContentValues, type CourseRow } from './content-values.js';
import { isCourseStarted } from './started.js';

export type ContentRefusal = 'kind_in_use' | 'not_launchable' | 'no_file' | 'has_modules';

type CurrentCourse = Pick<CourseRow, 'kind' | 'published' | 'hasModules' | 'videoId'>;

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
  const newKind = current.kind !== null && current.kind !== content.kind;
  return newKind && (await isCourseStarted(tx, id)) ? 'kind_in_use' : undefined;
}
