import 'server-only';
import { PersonParams } from '@open-lms/contracts';
import type { ApiCallContext, ApiResult } from './call';
import { callApiFile } from './call-file';

// The API reads the person's lesson history and makes the whole ZIP before it answers.
const TIMEOUT_MS = 5 * 60 * 1000;

/** Everything the LMS keeps about the signed-in person, as a ZIP. */
export const fetchMyData = (context?: ApiCallContext): Promise<ApiResult<ArrayBuffer>> =>
  callApiFile({ method: 'GET', path: '/me/data-export', timeoutMs: TIMEOUT_MS }, context);

/** The same about somebody else, for an admin. The id is read as untrusted input. */
export async function fetchPersonData(
  id: string,
  context?: ApiCallContext,
): Promise<ApiResult<ArrayBuffer>> {
  const params = PersonParams.safeParse({ id });
  if (!params.success) {
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } };
  }
  const path = `/people/${params.data.id}/data-export`;
  return callApiFile({ method: 'GET', path, timeoutMs: TIMEOUT_MS }, context);
}
