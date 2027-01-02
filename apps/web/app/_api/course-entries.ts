import 'server-only';
import {
  CourseEntries,
  CourseEntry,
  type ApproveEntryBody,
  type CourseEntriesQuery,
  type CourseEntryParams,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, telling, type ApiResult, type Told } from './admin-call';

const pathOf = (courseId: string): string => `/courses/${courseId}/entries`;

/** What people added to the collections of a course, the newest first. */
export function fetchCourseEntries(
  courseId: string,
  { show, limit, search, cursor }: CourseEntriesQuery,
): Promise<ApiResult<CourseEntries>> {
  const query = new URLSearchParams({
    show,
    limit: String(limit),
    ...(search && { search }),
    ...(cursor && { cursor }),
  });
  return callAdminApi({ path: `${pathOf(courseId)}?${query.toString()}`, shape: CourseEntries });
}

/** Lets others read it. Refused when its writer changed it since it was read. */
export const approveCourseEntry = (
  { courseId, entryId }: CourseEntryParams,
  body: ApproveEntryBody,
): Promise<Told<CourseEntry, 'not_published'>> =>
  telling(
    {
      method: 'POST',
      path: `${pathOf(courseId)}/${entryId}/approve`,
      body,
      shape: CourseEntry,
    },
    'course_not_published',
    'not_published',
  );

export const removeCourseEntry = ({
  courseId,
  entryId,
}: CourseEntryParams): Promise<ApiResult<null>> =>
  callAdminApi({ method: 'DELETE', path: `${pathOf(courseId)}/${entryId}`, shape: z.null() });
