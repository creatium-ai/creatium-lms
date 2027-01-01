import 'server-only';
import {
  HAND_IN_FILE_LIMITS,
  HandInFileParams,
  KeepHandInFileQuery,
  MyHandInFileParams,
  MyHandIns,
} from '@open-lms/contracts';
import { z } from 'zod';
import { askApi, callApi, readAnswer, type ApiCallContext, type ApiResult } from './call';
import { failed, forwardUpload } from './forward-upload';

/** As long as a small file can take on a slow line. */
const FILE_TIMEOUT_MS = 60_000;
const NOT_THERE = failed('not_found', 404);

/** Null for anything but ids, which never get into the address of a call. */
function mine(rawParams: unknown): string | null {
  const { data } = MyHandInFileParams.safeParse(rawParams);
  return data ? `/me/attempts/${data.attemptId}/hand-in-files/${data.fileId}` : null;
}

/** Keeps a file for the next version. What it is, is told by the API from its bytes. */
export async function forwardHandInFile(
  request: Request,
  rawParams: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MyHandIns>> {
  const path = mine(rawParams);
  if (path === null) {
    return NOT_THERE;
  }
  const fileName = new URL(request.url).searchParams.get('fileName');
  const query = KeepHandInFileQuery.safeParse({ fileName });
  if (!query.success) {
    return failed('validation_failed', 400);
  }
  const target = {
    path: `${path}?${new URLSearchParams(query.data).toString()}`,
    method: 'PUT' as const,
    type: 'application/octet-stream',
    maxBytes: HAND_IN_FILE_LIMITS.fileBytes,
    shape: MyHandIns,
  };
  return forwardUpload(request, target, context);
}

export async function removeHandInFile(
  rawParams: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MyHandIns>> {
  const path = mine(rawParams);
  return path === null ? NOT_THERE : callApi({ method: 'DELETE', path, shape: MyHandIns }, context);
}

async function open(path: string | null, context?: ApiCallContext): Promise<ApiResult<Response>> {
  if (path === null) {
    return NOT_THERE;
  }
  const asked = await askApi({ method: 'GET', path, timeoutMs: FILE_TIMEOUT_MS }, context);
  return asked.ok && !asked.data.ok ? readAnswer(asked.data, z.never()) : asked;
}

export const openMyHandInFile = (rawParams: unknown, context?: ApiCallContext) =>
  open(mine(rawParams), context);

/** A file of someone's work, for whoever may see that work. */
export function openHandInFile(rawParams: unknown, context?: ApiCallContext) {
  const { data } = HandInFileParams.safeParse(rawParams);
  const path = data
    ? `/progress/courses/${data.courseId}/hand-ins/${data.handInId}/files/${data.fileId}`
    : null;
  return open(path, context);
}
