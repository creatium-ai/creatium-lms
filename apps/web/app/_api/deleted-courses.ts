import 'server-only';
import { DeletedCourse, RestorableCourseList, RestoredCourse } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';
import { Course } from './course-shape';

const DELETED = '/deleted-courses';
const one = (id: string): string => `${DELETED}/${encodeURIComponent(id)}`;

const Restored = RestoredCourse.extend({ course: Course });
export type Restored = ReturnType<typeof Restored.parse>;

/** One page of the courses that can still be brought back. `query` is the API's own query string. */
export const fetchDeletedCourses = (
  query: string,
  session?: ApiSession,
): Promise<ApiResult<RestorableCourseList>> =>
  callAdminApi({ path: `${DELETED}?${query}`, shape: RestorableCourseList }, session);

/** It comes back as a draft, with everything that was in it. */
export const restoreCourse = (id: string, session?: ApiSession): Promise<ApiResult<Restored>> =>
  callAdminApi({ method: 'POST', path: `${one(id)}/restore`, shape: Restored }, session);

/** For good. The API refuses (409) when someone was enrolled in it since. */
export const deleteCourseForGood = (
  id: string,
  session?: ApiSession,
): Promise<ApiResult<DeletedCourse>> =>
  callAdminApi({ method: 'DELETE', path: one(id), shape: DeletedCourse }, session);
