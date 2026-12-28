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

export const saveCoursePicture = (
  courseId: string,
  body: CoursePictureBody,
  session?: ApiSession,
): Promise<AdminResult<Course>> =>
  callAdminApi({ method: 'PUT', path: pathOf(courseId), body, shape: Course }, session);
