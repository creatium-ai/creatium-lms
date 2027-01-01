import 'server-only';
import {
  CourseParams,
  GRADE_FILE_LIMITS,
  GradeFileCheckResponse,
  GradeFileQuery,
  GradeFileResponse,
} from '@open-lms/contracts';
import type { ApiCallContext } from './call';
import { forwardFile, refusedHere } from './forward-file';

const { bytes } = GRADE_FILE_LIMITS;
const INVALID = 400;
const pathOf = (courseId: string): string =>
  `/progress/courses/${encodeURIComponent(courseId)}/gradebook/spreadsheet`;

/** What saving this file of scores would do. Nothing is saved. */
export async function forwardGradeCheck(
  params: CourseParams,
  request: Request,
  context?: ApiCallContext,
) {
  const course = CourseParams.safeParse(params);
  if (!course.success) {
    return refusedHere('validation_failed', INVALID);
  }
  const path = `${pathOf(course.data.courseId)}/check`;
  return forwardFile({ path, shape: GradeFileCheckResponse, bytes }, request, context);
}

/** Corrects the scores of the file, as the check showed it. */
export async function forwardGrades(
  params: CourseParams,
  request: Request,
  context?: ApiCallContext,
) {
  const course = CourseParams.safeParse(params);
  const asked = GradeFileQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!course.success || !asked.success) {
    return refusedHere('validation_failed', INVALID);
  }
  const path = pathOf(course.data.courseId);
  const call = { path, query: asked.data, shape: GradeFileResponse, bytes };
  return forwardFile(call, request, context);
}
