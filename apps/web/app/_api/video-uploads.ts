import 'server-only';
import {
  CancelledVideoUpload,
  CompleteVideoUploadQuery,
  ItemParams,
  ModuleParams,
  CourseParams,
  CreateVideoUploadBody,
  VideoUpload,
  VideoUploadList,
  VideoUploadParams,
} from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';
import { CompletedUpload } from './course-shape';

// Completing joins the parts and reads the file back, which takes a while for a big one.
const COMPLETE_TIMEOUT_MS = 120_000;
const INVALID = 400;

const invalid = {
  ok: false,
  failure: { code: 'validation_failed', status: INVALID, requestId: null },
} as const;

/** What a video is sent to: a module, as a new lesson, a lesson, or else the course itself. */
export interface UploadTarget {
  courseId: string;
  moduleId?: string;
  itemId?: string;
}

function pathTo(target: UploadTarget): string | null {
  if (target.moduleId !== undefined) {
    const { data } = ModuleParams.safeParse(target);
    return data ? `/courses/${data.courseId}/modules/${data.moduleId}/video-uploads` : null;
  }
  if (target.itemId !== undefined) {
    const { data } = ItemParams.safeParse(target);
    return data ? `/courses/${data.courseId}/items/${data.itemId}/video-uploads` : null;
  }
  const { data } = CourseParams.safeParse(target);
  return data ? `/courses/${data.courseId}/video-uploads` : null;
}

/** Starts an upload. The API refuses a file over the install's limit here, before any byte. */
export async function startVideoUpload(
  target: UploadTarget,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<VideoUpload>> {
  const path = pathTo(target);
  const body = CreateVideoUploadBody.safeParse(input);
  if (path === null || !body.success) {
    return invalid;
  }
  return callApi({ method: 'POST', path, body: body.data, shape: VideoUpload }, context);
}

/** Every upload still open for a course, its modules and its lessons. */
export async function listVideoUploads(
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<VideoUploadList>> {
  const params = CourseParams.safeParse({ courseId });
  if (!params.success) {
    return invalid;
  }
  const path = `/courses/${params.data.courseId}/video-uploads`;
  return callApi({ method: 'GET', path, shape: VideoUploadList }, context);
}

async function onUpload<T>(
  uploadId: string,
  run: (path: string) => Promise<ApiResult<T>>,
): Promise<ApiResult<T>> {
  const params = VideoUploadParams.safeParse({ uploadId });
  return params.success ? run(`/video-uploads/${params.data.uploadId}`) : invalid;
}

export const readVideoUpload = (id: string, context?: ApiCallContext) =>
  onUpload(id, (path) => callApi({ method: 'GET', path, shape: VideoUpload }, context));

export const cancelVideoUpload = (id: string, context?: ApiCallContext) =>
  onUpload(id, (path) => callApi({ method: 'DELETE', path, shape: CancelledVideoUpload }, context));

/**
 * Makes the file the video of what it was sent to. Asking again after a lost answer is safe. `seen`: whether the
 * page showed a published course, as its address says it.
 */
export async function completeVideoUpload(
  id: string,
  seen: Readonly<Record<string, string>> = {},
  context?: ApiCallContext,
): Promise<ApiResult<CompletedUpload>> {
  if (!CompleteVideoUploadQuery.safeParse(seen).success) {
    return invalid;
  }
  return onUpload(id, (path) =>
    callApi(
      {
        method: 'POST',
        path: `${path}/complete`,
        query: seen,
        shape: CompletedUpload,
        timeoutMs: COMPLETE_TIMEOUT_MS,
      },
      context,
    ),
  );
}
