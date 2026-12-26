import 'server-only';
import { PersonParams } from '@open-lms/contracts';
import type { ApiCallContext, ApiResult } from './call';
import { callApiFile } from './call-file';

/** Everything the LMS keeps about the signed-in person, as a ZIP. */
export const fetchMyData = (context?: ApiCallContext): Promise<ApiResult<ArrayBuffer>> =>
  callApiFile({ method: 'GET', path: '/me/data-export' }, context);

/** The same about somebody else, for an admin. The id is read as untrusted input. */
export async function fetchPersonData(
  id: string,
  context?: ApiCallContext,
): Promise<ApiResult<ArrayBuffer>> {
  const params = PersonParams.safeParse({ id });
  if (!params.success) {
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } };
  }
  return callApiFile({ method: 'GET', path: `/people/${params.data.id}/data-export` }, context);
}
