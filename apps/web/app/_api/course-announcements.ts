import 'server-only';
import {
  AnnouncementsQuery,
  CourseAnnouncement,
  CourseAnnouncements,
  CourseParams,
  LearnerAnnouncements,
  type CreateAnnouncementBody,
  type EditAnnouncementBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, telling } from './admin-call';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const pathOf = (courseId: string) => `/courses/${encodeURIComponent(courseId)}/announcements`;
const oneOf = (courseId: string, id: string) => `${pathOf(courseId)}/${encodeURIComponent(id)}`;
/** What the card shows at first, and adds each time it is asked for more. */
const LIMIT = '10';

export const fetchAnnouncements = (courseId: string, cursor?: string) =>
  callAdminApi({
    path: pathOf(courseId),
    query: { limit: LIMIT, cursor },
    shape: CourseAnnouncements,
  });

export const addAnnouncement = (courseId: string, body: CreateAnnouncementBody) =>
  telling(
    { method: 'POST', path: pathOf(courseId), body, shape: CourseAnnouncement },
    'too_many_requests',
    'limit',
  );

export const changeAnnouncement = (courseId: string, id: string, body: EditAnnouncementBody) =>
  callAdminApi({ method: 'PUT', path: oneOf(courseId, id), body, shape: CourseAnnouncement });

export const removeAnnouncement = (courseId: string, id: string) =>
  callAdminApi({ method: 'DELETE', path: oneOf(courseId, id), shape: z.null() });

const Asked = CourseParams.extend(AnnouncementsQuery.shape);

/** For the signed-in learner. What arrives is read as untrusted input before it is in an address. */
export async function myAnnouncements(
  input: { courseId: string; limit?: string; cursor?: string },
  context?: ApiCallContext,
): Promise<ApiResult<LearnerAnnouncements>> {
  const asked = Asked.safeParse(input);
  if (!asked.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  const { courseId, limit, cursor } = asked.data;
  const query = { limit: String(limit), cursor };
  return callApi(
    { method: 'GET', path: `/me${pathOf(courseId)}`, query, shape: LearnerAnnouncements },
    context,
  );
}
