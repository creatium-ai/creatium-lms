import 'server-only';
import {
  AskedCourses,
  CourseRequests,
  JoinRulesNow,
  RequestsAnswered,
  type AnswerRequestsBody,
  type JoinRulesEdit,
} from '@open-lms/contracts';
import { callAdminApi } from './admin-call';

const pathOf = (courseId: string) => `/courses/${encodeURIComponent(courseId)}`;

/** The courses people ask for, for whoever may say yes. */
export const fetchAskedCourses = () =>
  callAdminApi({ path: '/courses/join-requests', shape: AskedCourses });

/** How people join the course, who asked for it and who waits for a place. */
export const fetchCourseRequests = (courseId: string) =>
  callAdminApi({ path: `${pathOf(courseId)}/join-requests`, shape: CourseRequests });

export const saveJoinRules = (courseId: string, body: JoinRulesEdit) =>
  callAdminApi({
    path: `${pathOf(courseId)}/join-rules`,
    method: 'PUT',
    body,
    shape: JoinRulesNow,
  });

export const answerCourseRequests = (courseId: string, body: AnswerRequestsBody) =>
  callAdminApi({
    path: `${pathOf(courseId)}/join-requests/answer`,
    method: 'POST',
    body,
    shape: RequestsAnswered,
  });
