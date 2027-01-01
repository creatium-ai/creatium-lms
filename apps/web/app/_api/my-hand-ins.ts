import 'server-only';
import { AttemptParams, HandInWorkBody, MyHandIns } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const refused = <T>(code: 'not_found' | 'validation_failed', status: number): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId: null },
});

/** Null for anything but an id, which never gets into the address of a call. */
function pathOf(attemptId: string): string | null {
  const params = AttemptParams.safeParse({ attemptId });
  return params.success ? `/me/attempts/${params.data.attemptId}/hand-ins` : null;
}

/** What the signed-in person handed in for one assignment. */
export async function readMyHandIns(
  attemptId: string,
  context?: ApiCallContext,
): Promise<ApiResult<MyHandIns>> {
  const path = pathOf(attemptId);
  return path === null
    ? refused('not_found', 404)
    : callApi({ method: 'GET', path, shape: MyHandIns }, context);
}

/** Hands in one version. What arrives is read as untrusted input. */
export async function handInMyWork(
  attemptId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MyHandIns>> {
  const path = pathOf(attemptId);
  if (path === null) {
    return refused('not_found', 404);
  }
  const body = HandInWorkBody.safeParse(input);
  return body.success
    ? callApi({ method: 'POST', path, body: body.data, shape: MyHandIns }, context)
    : refused('validation_failed', 400);
}
