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
  const params = new URL(request.url).searchParams;
  const key = params.get('key');
  const query = UploadLessonFileQuery.safeParse({
    fileName: params.get('fileName'),
    ...(key === null ? {} : { key }),
  });
  if (!query.success) {
    const { failure } = failed('validation_failed', 400);
    const paths = query.error.issues.map(({ path }) => `query.${String(path[0])}`);
    return { ok: false, failure: { ...failure, paths } };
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
