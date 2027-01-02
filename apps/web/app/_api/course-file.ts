import 'server-only';
import {
  CheckedCourseFile,
  COURSE_FILE_MAX_BYTES,
  CourseParams,
  ImportCourseQuery,
  MOODLE_FILE_TYPE,
} from '@open-lms/contracts';
import { z } from 'zod';
import { askApi, readAnswer, type ApiCallContext, type ApiResult } from './call';
import { ImportedCourse, ImportedMoodleCourse } from './course-file-answer';
import { failed, forwardUpload, HOUR_MS } from './forward-upload';
import { forwardZip } from './packages';

/** The file of a course, as it comes: it is never held here as a whole. */
export async function openCourseFile(
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<Response>> {
  const params = CourseParams.safeParse({ courseId });
  if (!params.success) {
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } };
  }
  const path = `/courses/${params.data.courseId}/export`;
  const asked = await askApi({ method: 'GET', path, timeoutMs: HOUR_MS }, context);
  return asked.ok && !asked.data.ok ? readAnswer(asked.data, z.never()) : asked;
}

/** The address on the API with the key of this try, or null when that is none. */
function pathWithKey(request: Request, path: string): string | null {
  const { searchParams } = new URL(request.url);
  const query = ImportCourseQuery.safeParse({ key: searchParams.get('key') ?? undefined });
  if (!query.success) {
    return null;
  }
  const { key } = query.data;
  return key ? `${path}?key=${key}` : path;
}

/** Hands on the file of a course with its key, and with nothing else from the address. */
async function forwardWithKey<T>(
  request: Request,
  to: string,
  shape: z.ZodType<T>,
  context?: ApiCallContext,
): Promise<ApiResult<T>> {
  const path = pathWithKey(request, to);
  return path === null
    ? failed('validation_failed', 400)
    : forwardZip(request, { path, method: 'POST' }, shape, context);
}

/** To be looked into. Nothing is made of it. */
export const forwardFileToCheck = (
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<CheckedCourseFile>> =>
  forwardWithKey(request, '/courses/import/check', CheckedCourseFile, context);

/** Waits while the API makes a draft of it. */
export const forwardCourseFile = (
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<ImportedCourse>> =>
  forwardWithKey(request, '/courses/import', ImportedCourse, context);

/** The same for the backup of a course in Moodle. */
export async function forwardMoodleFile(
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<ImportedMoodleCourse>> {
  const path = pathWithKey(request, '/courses/import/moodle');
  if (path === null) {
    return failed('validation_failed', 400);
  }
  const target = { path, method: 'POST', type: MOODLE_FILE_TYPE } as const;
  const shape = ImportedMoodleCourse;
  return forwardUpload(request, { ...target, maxBytes: COURSE_FILE_MAX_BYTES, shape }, context);
}
