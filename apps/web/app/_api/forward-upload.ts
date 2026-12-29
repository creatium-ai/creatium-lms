import 'server-only';
import type { z } from 'zod';
import { readAnswer, type ApiCallContext, type ApiFailure, type ApiResult } from './call';
import { putStream } from './put-stream';
import { contextOfStream } from './stream-context';

const WHOLE = /^\d{1,15}$/;
/** As long as the API itself waits for an upload. */
export const HOUR_MS = 60 * 60 * 1000;

export interface UploadTarget<T> {
  /** On the API, with its query. */
  path: string;
  method: 'PUT' | 'POST';
  /** The type the API is told, whatever the browser said. */
  type: string;
  maxBytes: number;
  shape: z.ZodType<T>;
}

export const failed = (code: ApiFailure['code'], status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

const notSignedIn = (renewalPending = false) =>
  renewalPending ? failed('auth_unavailable', 503) : failed('unauthenticated', 401);

/** The size the browser announced, or why the file cannot be taken. */
function lengthOf(
  request: Request,
  maxBytes: number,
): number | 'validation_failed' | 'payload_too_large' {
  const given = request.headers.get('content-length') ?? '';
  const length = WHOLE.test(given) ? Number(given) : 0;
  if (length === 0) {
    return 'validation_failed';
  }
  return length > maxBytes ? 'payload_too_large' : length;
}

const headersOf = (
  token: string,
  type: string,
  length: number,
  company: ApiCallContext['company'],
) => ({
  ...company,
  authorization: `Bearer ${token}`,
  accept: 'application/json',
  'content-type': type,
  'content-length': String(length),
});

/**
 * Passes a whole file on to the API as it arrives, and waits while the API checks it. A browser
 * that goes away before the last byte ends the call to the API too.
 */
export async function forwardUpload<T>(
  request: Request,
  { path, method, type, maxBytes, shape }: UploadTarget<T>,
  context?: ApiCallContext,
): Promise<ApiResult<T>> {
  const length = lengthOf(request, maxBytes);
  if (typeof length === 'string') {
    return failed(length, length === 'payload_too_large' ? 413 : 400);
  }
  const { token, renewalPending, baseUrl, company } = context ?? (await contextOfStream());
  if (token === null) {
    return notSignedIn(renewalPending);
  }
  if (baseUrl === null || request.body === null) {
    console.error('API_BASE_URL is not set, so the web app cannot reach the API.');
    return failed('unexpected', 0);
  }
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(HOUR_MS)]);
  const url = `${baseUrl}${path}`;
  const headers = headersOf(token, type, length, company);
  try {
    const answer = await putStream({ url, method, headers, body: request.body, signal });
    return await readAnswer<T>(answer, shape);
  } catch {
    return failed('unreachable', 0);
  }
}
