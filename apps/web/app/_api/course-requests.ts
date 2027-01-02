import 'server-only';
import { CourseRequestSettings } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const PATH = '/admin/course-requests';

/** Whether a request for a course goes to the direct manager of the person who asks. */
export const fetchRequestSettings = (): Promise<ApiResult<CourseRequestSettings>> =>
  callAdminApi({ path: PATH, shape: CourseRequestSettings });

export const changeRequestSettings = (
  body: CourseRequestSettings,
): Promise<ApiResult<CourseRequestSettings>> =>
  callAdminApi({ method: 'PUT', path: PATH, body, shape: CourseRequestSettings });
