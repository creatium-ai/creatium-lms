import 'server-only';
import { LessonHistory } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

/** When one learner started, last visited and finished each lesson of a course. */
export const fetchLessonHistory = (
  courseId: string,
  userId: string,
  session?: ApiSession,
): Promise<ApiResult<LessonHistory>> =>
  callAdminApi(
    {
      path: `/progress/courses/${encodeURIComponent(courseId)}/learners/${encodeURIComponent(userId)}/lessons`,
      shape: LessonHistory,
    },
    session,
  );
