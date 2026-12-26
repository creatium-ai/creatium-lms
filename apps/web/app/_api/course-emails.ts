import 'server-only';
import { CourseEmails, type CourseEmailsBody } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const PATH = '/admin/course-emails';

/** Whether learners get an email about a new course, and whether any can go out. */
export const fetchCourseEmails = (): Promise<ApiResult<CourseEmails>> =>
  callAdminApi({ path: PATH, shape: CourseEmails });

export const changeCourseEmails = (body: CourseEmailsBody): Promise<ApiResult<CourseEmails>> =>
  callAdminApi({ method: 'PUT', path: PATH, body, shape: CourseEmails });
