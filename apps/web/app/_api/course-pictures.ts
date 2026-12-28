import 'server-only';
import { BrandPicture, type CoursePictureBody } from '@open-lms/contracts';
import { callAdminApi, type ApiResult as AdminResult, type ApiSession } from './admin-call';
import { callApi, type ApiCallContext, type ApiResult } from './call';
import { Course } from './course-shape';

const pathOf = (courseId: string): string => `/courses/${encodeURIComponent(courseId)}/picture`;

/** The picture uploaded for a course, for a page of the admin area. */
export const readCoursePicture = (
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<BrandPicture>> =>
  callApi({ method: 'GET', path: pathOf(courseId), shape: BrandPicture }, context);

/** The same for one of the person's own courses. */
export const readMyCoursePicture = (
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<BrandPicture>> =>
  callApi({ method: 'GET', path: `/me${pathOf(courseId)}`, shape: BrandPicture }, context);

/** Refused (409, at `wasPublished`) when it was seen as a draft and is published by now. */
export function saveCoursePicture(
  courseId: string,
  body: CoursePictureBody,
  wasPublished?: boolean,
  session?: ApiSession,
): Promise<AdminResult<Course>> {
  const seen = wasPublished === undefined ? '' : `?wasPublished=${wasPublished}`;
  const path = `${pathOf(courseId)}${seen}`;
  return callAdminApi({ method: 'PUT', path, body, shape: Course }, session);
}
