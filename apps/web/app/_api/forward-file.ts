import 'server-only';
import { IMPORT_MEDIA_TYPE } from '@open-lms/contracts';
import { callApi, type ApiCall, type ApiCallContext, type ApiResult } from './call';

const WHOLE = /^\d{1,15}$/;
// The API reads the file, then writes all that is in it in one go.
const TIMEOUT_MS = 5 * 60 * 1000;

export const refusedHere = (code: 'validation_failed' | 'payload_too_large', status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

interface FileCall<T> extends Pick<ApiCall<T>, 'path' | 'query' | 'shape'> {
  /** The most the API takes. */
  bytes: number;
  /** What the API calls the file. A CSV file when left out. */
  type?: string;
}

/** Hands on the file the browser sent, unless it says it is empty or larger than the API takes. */
export async function forwardFile<T>(
  { bytes, type = IMPORT_MEDIA_TYPE, ...call }: FileCall<T>,
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<T>> {
  const given = request.headers.get('content-length') ?? '';
  const length = WHOLE.test(given) ? Number(given) : 0;
  if (length === 0) {
    return refusedHere('validation_failed', 400);
  }
  if (length > bytes) {
    return refusedHere('payload_too_large', 413);
  }
  const file = { type, bytes: await request.arrayBuffer() };
  return callApi({ ...call, method: 'POST', file, timeoutMs: TIMEOUT_MS }, context);
}
