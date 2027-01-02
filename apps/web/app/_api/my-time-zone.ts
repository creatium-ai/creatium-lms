import 'server-only';
import { MyTimeZone } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

/** Keeps the time zone of the person's browser. What arrives is read as untrusted input. */
export async function keepMyTimeZone(
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MyTimeZone>> {
  const body = MyTimeZone.safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  const path = '/me/time-zone';
  return callApi({ method: 'PUT', path, body: body.data, shape: MyTimeZone }, context);
}
