import 'server-only';
import {
  Captions,
  CAPTIONS_MAX_BYTES,
  CAPTIONS_MEDIA_TYPE,
  CaptionsList,
  CaptionsParams,
  CaptionsSeen,
  CaptionsUpload,
  VideoParams,
} from '@open-lms/contracts';
import { callApi, type ApiCall, type ApiCallContext, type ApiResult } from './call';

const WHOLE = /^\d{1,15}$/;

const refused = (code: 'validation_failed' | 'payload_too_large', status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;
const invalid = refused('validation_failed', 400);

/** The languages an uploaded video has captions in. */
export async function listCaptions(
  videoId: string,
  context?: ApiCallContext,
): Promise<ApiResult<CaptionsList>> {
  const params = VideoParams.safeParse({ videoId });
  if (!params.success) {
    return invalid;
  }
  const path = `/videos/${params.data.videoId}/captions`;
  return callApi({ method: 'GET', path, shape: CaptionsList }, context);
}

/** Where the captions are, from an address of ours. Null when it names none. */
function placeOf(given: Readonly<Record<string, string>>): string | null {
  const params = CaptionsParams.safeParse(given);
  return params.success ? `/videos/${params.data.videoId}/captions/${params.data.language}` : null;
}

/** What the author saw before the change, as the address says. Null when it says something else. */
function seenBy(request: Request): CaptionsSeen | null {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  return CaptionsSeen.safeParse(query).data ?? null;
}

const change = (call: Omit<ApiCall<CaptionsList>, 'shape'>, context?: ApiCallContext) =>
  callApi({ ...call, shape: CaptionsList }, context);

/** Passes a captions file on, unless it says that it is empty or larger than the API takes. */
export async function forwardCaptions(
  request: Request,
  given: Readonly<Record<string, string>>,
  context?: ApiCallContext,
): Promise<ApiResult<CaptionsUpload>> {
  const path = placeOf(given);
  const query = seenBy(request);
  const announced = request.headers.get('content-length') ?? '';
  const length = WHOLE.test(announced) ? Number(announced) : 0;
  if (path === null || query === null || length === 0) {
    return invalid;
  }
  if (length > CAPTIONS_MAX_BYTES) {
    return refused('payload_too_large', 413);
  }
  const file = { type: CAPTIONS_MEDIA_TYPE, bytes: await request.arrayBuffer() };
  return callApi({ method: 'PUT', path, query, file, shape: CaptionsUpload }, context);
}

export async function deleteCaptions(
  request: Request,
  given: Readonly<Record<string, string>>,
  context?: ApiCallContext,
): Promise<ApiResult<CaptionsList>> {
  const path = placeOf(given);
  const query = seenBy(request);
  return path === null || query === null
    ? invalid
    : change({ method: 'DELETE', path, query }, context);
}

/** Captions of a video the person may watch now. */
export async function readMyCaptions(
  given: Readonly<Record<string, string>>,
  context?: ApiCallContext,
): Promise<ApiResult<Captions>> {
  const path = placeOf(given);
  return path === null
    ? invalid
    : callApi({ method: 'GET', path: `/me${path}`, shape: Captions }, context);
}
