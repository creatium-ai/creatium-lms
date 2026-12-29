import 'server-only';
import { LessonFile, UploadLessonFileQuery } from '@open-lms/contracts';
import type { ApiCallContext, ApiResult } from './call';
import { failed, forwardUpload } from './forward-upload';
import { MAX_LESSON_FILE_BYTES } from './lesson-file';

/** Keeps a file for a lesson. What it is, is told by the API from its bytes, not by its name. */
export async function forwardLessonFile(
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<LessonFile>> {
  const fileName = new URL(request.url).searchParams.get('fileName');
  const query = UploadLessonFileQuery.safeParse({ fileName });
  if (!query.success) {
    const { failure } = failed('validation_failed', 400);
    return { ok: false, failure: { ...failure, paths: ['query.fileName'] } };
  }
  if (request.body === null) {
    return failed('validation_failed', 400);
  }
  const target = {
    path: `/lesson-files?${new URLSearchParams(query.data).toString()}`,
    method: 'POST' as const,
    type: 'application/octet-stream',
    maxBytes: MAX_LESSON_FILE_BYTES,
    shape: LessonFile,
  };
  return forwardUpload(request, target, context);
}
