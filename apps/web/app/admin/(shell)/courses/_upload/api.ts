import { VideoUpload, VideoUploadList, type CreateVideoUploadBody } from '@open-lms/contracts';
import { z } from 'zod';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import { CompletedUpload } from '../../../../_api/course-shape';
import type { VideoPlace } from './place';
import { putFile } from './put-file';

/**
 * One of the API's codes, or `unreachable`, `unexpected`, `blocked`, `over_limit`, `file_unreadable`
 * or `published_meanwhile`.
 */
export interface UploadProblem {
  code: string;
  limit?: number;
  /** Nothing was started: the same file can be tried again as it is. */
  canRetry?: boolean;
}
export type Answer<T> = { ok: true; data: T } | ({ ok: false } & UploadProblem);

export interface UploadApi {
  read: (uploadId: string) => Promise<Answer<VideoUpload>>;
  /** `wasPublished`: whether the page showed a published course. */
  complete: (uploadId: string, wasPublished?: boolean) => Promise<Answer<CompletedUpload>>;
  /** Sends one part. `onSent` hears how many of its bytes have left so far. */
  send: (
    part: PartToSend,
    onSent: (bytes: number) => void,
    signal: AbortSignal,
  ) => Promise<Answer<null>>;
}

export interface PartToSend {
  uploadId: string;
  partNumber: number;
  bytes: Blob;
}

const ROOT = '/admin-api';
const uploadPath = (id: string): string => `${ROOT}/video-uploads/${encodeURIComponent(id)}`;

function pathOf({ courseId, moduleId, itemId }: VideoPlace): string {
  const course = `${ROOT}/courses/${encodeURIComponent(courseId)}`;
  if (moduleId !== undefined) {
    return `${course}/modules/${encodeURIComponent(moduleId)}/video-uploads`;
  }
  return itemId === undefined
    ? `${course}/video-uploads`
    : `${course}/items/${encodeURIComponent(itemId)}/video-uploads`;
}

/** The course was a draft on the page. The video goes in once the person knows that it is live. */
export const PUBLISHED_MEANWHILE = 'published_meanwhile';
const UNREACHABLE = { ok: false, code: 'unreachable' } as const;

const TOO_LARGE = 413;

// A proxy says these about the moment and not about the call.
const FOR_NOW = new Set([408, 429]);

/** "Blocked" is a refusal that the LMS did not write: a firewall or a proxy in front of it did. */
function problemOf(status: number, json: unknown): UploadProblem {
  const refusal = UploadRefusal.safeParse(json);
  if (refusal.success) {
    const { code, limit, paths } = refusal.data.error;
    const isLive = code === 'conflict' && paths?.includes('wasPublished');
    return { code: isLive ? PUBLISHED_MEANWHILE : code, limit };
  }
  return { code: status >= 400 && status < 500 && !FOR_NOW.has(status) ? 'blocked' : 'unexpected' };
}

async function call<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  shape: z.ZodType<T>,
  body?: unknown,
): Promise<Answer<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      cache: 'no-store',
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    });
  } catch {
    return UNREACHABLE;
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    return { ok: false, ...problemOf(response.status, json) };
  }
  const data = shape.safeParse(json);
  return data.success ? { ok: true, data: data.data } : { ok: false, code: 'unexpected' };
}

export const startUpload = (
  place: VideoPlace,
  body: CreateVideoUploadBody,
): Promise<Answer<VideoUpload>> => call('POST', pathOf(place), VideoUpload, body);

/** Every upload still open for a course, its modules and its lessons. */
export const openUploads = (courseId: string): Promise<Answer<VideoUploadList>> =>
  call('GET', pathOf({ courseId }), VideoUploadList);

export const cancelUpload = (uploadId: string): Promise<Answer<unknown>> =>
  call('DELETE', uploadPath(uploadId), z.unknown());

const send: UploadApi['send'] = async ({ uploadId, partNumber, bytes }, onSent, signal) => {
  const url = `${uploadPath(uploadId)}/parts/${partNumber}`;
  const end = await putFile({ url, type: 'application/octet-stream', bytes }, onSent, signal);
  if (end.kind !== 'answered') {
    return end.kind === 'lost' ? UNREACHABLE : { ok: false, code: end.kind };
  }
  if (end.good) {
    return { ok: true, data: null };
  }
  // A 413 on a part is a proxy size limit. Company storage refusals arrive as 409.
  return end.status === TOO_LARGE
    ? { ok: false, code: 'over_limit' }
    : { ok: false, ...problemOf(end.status, end.json) };
};

export const browserApi: UploadApi = {
  read: (id) => call('GET', uploadPath(id), VideoUpload),
  complete: (id, wasPublished) => {
    const seen = wasPublished === undefined ? '' : `?wasPublished=${wasPublished}`;
    return call('POST', `${uploadPath(id)}/complete${seen}`, CompletedUpload);
  },
  send,
};
