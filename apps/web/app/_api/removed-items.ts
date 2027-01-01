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
 * Puts one at the end of the last module: `removal` is the one that was seen. The API refuses (409) where it does not fit, with the
 * path of what is in the way: `moduleId`, `courseId`, `durationSeconds`, the id of the lesson, or
 * `query.removal` when it was removed again since, or `query.wasPublished` after publication.
 */
export const restoreRemovedItem = (
  courseId: string,
  itemId: string,
  removal: string,
  wasPublished?: true,
  session?: ApiSession,
): Promise<ApiResult<CourseModules>> => {
  const query = new URLSearchParams({ removal, ...(wasPublished ? { wasPublished: 'true' } : {}) });
  return callAdminApi(
    {
      method: 'POST',
      path: `${removedOf(courseId)}/${encodeURIComponent(itemId)}/restore?${query.toString()}`,
      shape: CourseModules,
    },
    session,
  );
};
