import 'server-only';
import { CoachMemory, CoachMemoryBody } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const PATH = '/me/coach-memory';

/** Whether coaches remember the signed-in person's earlier sessions. */
export const readCoachMemory = (context?: ApiCallContext): Promise<ApiResult<CoachMemory>> =>
  callApi({ method: 'GET', path: PATH, shape: CoachMemory }, context);

/** Turns it on or off for them. What arrives is read as untrusted input. */
export async function changeCoachMemory(
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<CoachMemory>> {
  const body = CoachMemoryBody.safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  return callApi({ method: 'PUT', path: PATH, body: body.data, shape: CoachMemory }, context);
}

/** Deletes what coaches remember of them. */
export const deleteCoachMemory = (context?: ApiCallContext): Promise<ApiResult<CoachMemory>> =>
  callApi({ method: 'DELETE', path: PATH, shape: CoachMemory }, context);
