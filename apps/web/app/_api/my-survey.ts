import 'server-only';
import { AnswerSurveyBody, CourseParams, MySurvey } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const refused = <T>(code: 'not_found' | 'validation_failed', status: number): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId: null },
});

/** Null for anything but an id, which never gets into the address of a call. */
function pathOf(courseId: string): string | null {
  const params = CourseParams.safeParse({ courseId });
  return params.success ? `/me/courses/${params.data.courseId}/survey` : null;
}

/** What the signed-in person is asked about a course they finished. */
export async function readMySurvey(
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<MySurvey>> {
  const path = pathOf(courseId);
  return path === null
    ? refused('not_found', 404)
    : callApi({ method: 'GET', path, shape: MySurvey }, context);
}

/** Sends their answers. What arrives is read as untrusted input. */
export async function answerMySurvey(
  courseId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MySurvey>> {
  const path = pathOf(courseId);
  if (path === null) {
    return refused('not_found', 404);
  }
  const body = AnswerSurveyBody.safeParse(input);
  return body.success
    ? callApi({ method: 'POST', path, body: body.data, shape: MySurvey }, context)
    : refused('validation_failed', 400);
}

/** They do not want to answer, and are not asked again. */
export async function skipMySurvey(
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<MySurvey>> {
  const path = pathOf(courseId);
  return path === null
    ? refused('not_found', 404)
    : callApi({ method: 'POST', path: `${path}/skip`, shape: MySurvey }, context);
}
