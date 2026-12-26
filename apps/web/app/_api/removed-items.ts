import 'server-only';
import { RemovedItemList } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';
import { CourseModules } from './course-shape';

const PAGE = '20';
const removedOf = (courseId: string): string =>
  `/courses/${encodeURIComponent(courseId)}/removed-items`;

/** The lessons that can still be brought back, a page at a time: the one removed last is first. */
export const fetchRemovedItems = (
  courseId: string,
  cursor?: string,
  session?: ApiSession,
): Promise<ApiResult<RemovedItemList>> => {
  const query = new URLSearchParams({ limit: PAGE, ...(cursor ? { cursor } : {}) });
  return callAdminApi(
    { path: `${removedOf(courseId)}?${query.toString()}`, shape: RemovedItemList },
    session,
  );
};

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
