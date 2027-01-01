import 'server-only';
import { CheckedCourseFile, CourseParams, ImportCourseQuery } from '@open-lms/contracts';
import { z } from 'zod';
import { askApi, readAnswer, type ApiCallContext, type ApiResult } from './call';
import { ImportedCourse } from './course-file-answer';
import { HOUR_MS } from './forward-upload';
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

/** Hands on the file of a course to be looked into. Nothing is made of it. */
export const forwardFileToCheck = (
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<CheckedCourseFile>> =>
  forwardZip(
    request,
    { path: '/courses/import/check', method: 'POST' },
    CheckedCourseFile,
    context,
  );

/** Hands on the file of a course, and waits while the API makes a draft of it. */
export async function forwardCourseFile(
  request: Request,
  context?: ApiCallContext,
): Promise<ApiResult<ImportedCourse>> {
  const { searchParams } = new URL(request.url);
  const query = ImportCourseQuery.safeParse({ key: searchParams.get('key') ?? undefined });
  if (!query.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  const { key } = query.data;
  const path = `/courses/import${key ? `?key=${key}` : ''}`;
  return forwardZip(request, { path, method: 'POST' }, ImportedCourse, context);
}
