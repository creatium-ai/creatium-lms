import 'server-only';
import { RemovedItemList } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';
import { CourseModules } from './course-shape';

const MOST = 100;
const removedOf = (courseId: string): string =>
  `/courses/${encodeURIComponent(courseId)}/removed-items`;

/** The lessons that were taken out of a course last and can still be brought back. */
export const fetchRemovedItems = (
  courseId: string,
  session?: ApiSession,
): Promise<ApiResult<RemovedItemList>> =>
  callAdminApi({ path: `${removedOf(courseId)}?limit=${MOST}`, shape: RemovedItemList }, session);

/**
 * Puts one at the end of the last module. The API refuses (409) where it does not fit, with the
 * path of what is in the way: `moduleId`, `courseId`, `durationSeconds`, or the id of the lesson.
 */
export const restoreRemovedItem = (
  courseId: string,
  itemId: string,
  session?: ApiSession,
): Promise<ApiResult<CourseModules>> =>
  callAdminApi(
    {
      method: 'POST',
      path: `${removedOf(courseId)}/${encodeURIComponent(itemId)}/restore`,
      shape: CourseModules,
    },
    session,
  );
