import 'server-only';
import { ActiveCourse, ActiveCourseBody } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

/** Keeps the course a person picked in their account. What arrives is read as untrusted input. */
export async function pickActiveCourse(
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<ActiveCourse>> {
  const body = ActiveCourseBody.safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  const path = '/me/active-course';
  return callApi({ method: 'PUT', path, body: body.data, shape: ActiveCourse }, context);
}
