import 'server-only';
import {
  IMPORT_LIMITS,
  IMPORT_MEDIA_TYPE,
  ImportCheckResponse,
  ImportQuery,
  ImportResponse,
} from '@open-lms/contracts';
import { callApi, type ApiCall, type ApiCallContext, type ApiResult } from './call';

const WHOLE = /^\d{1,15}$/;
// The API reads the file, then writes everyone in it in one go.
const TIMEOUT_MS = 5 * 60 * 1000;

const refused = (code: 'validation_failed' | 'payload_too_large', status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

/** Reads the file the browser sent, unless it says it is empty or larger than the API takes. */
async function forward<T>(
  call: Pick<ApiCall<T>, 'path' | 'query' | 'shape'>,
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<T>> {
  const given = request.headers.get('content-length') ?? '';
  const length = WHOLE.test(given) ? Number(given) : 0;
  if (length === 0) {
    return refused('validation_failed', 400);
  }
  if (length > IMPORT_LIMITS.bytes) {
    return refused('payload_too_large', 413);
  }
  const file = { type: IMPORT_MEDIA_TYPE, bytes: await request.arrayBuffer() };
  return callApi({ ...call, method: 'POST', file, timeoutMs: TIMEOUT_MS }, context);
}

// Only what the page may ask for is handed on. Nothing asked is as the page works without it.
const Asked = ImportQuery.pick({ updateExisting: true, changes: true });
function askedOf(request: Request) {
  const asked = Asked.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  return asked.success
    ? {
        changes: asked.data.changes,
        updateExisting: asked.data.updateExisting ? 'true' : undefined,
      }
    : undefined;
}

/** What an import of this file would do. Nothing is changed. */
export async function forwardImportCheck(request: Request, context?: ApiCallContext) {
  const asked = askedOf(request);
  if (!asked) {
    return refused('validation_failed', 400);
  }
  const query = { updateExisting: asked.updateExisting };
  const call = { path: '/people/import/check', query, shape: ImportCheckResponse };
  return forward(call, request, context);
}

/**
 * Adds the new people of the file, and when asked changes those who are here as the check showed.
 * Lines that cannot be used are left out and counted.
 */
export async function forwardImport(request: Request, context?: ApiCallContext) {
  const asked = askedOf(request);
  if (!asked) {
    return refused('validation_failed', 400);
  }
  const query = { skipRefused: 'true', ...asked };
  return forward({ path: '/people/import', query, shape: ImportResponse }, request, context);
}
