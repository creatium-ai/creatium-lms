import 'server-only';
import {
  LtiSharedCourse,
  LtiSharedCourseList,
  LtiVisit,
  LtiVisitStarted,
  type AddLtiSharedCourse,
  type ChangeLtiSharedCourse,
  type FinishLtiVisit,
  type StartLtiVisit,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult } from './admin-call';
import { askPublic } from './ask-public';

const SHARED = '/admin/lti/shared-courses';
const one = (id: string): string => `${SHARED}/${encodeURIComponent(id)}`;

/** The courses of this LMS that people open from another one. */
export const fetchSharedCourses = (): Promise<ApiResult<LtiSharedCourseList>> =>
  callAdminApi({ path: SHARED, shape: LtiSharedCourseList });

export const addSharedCourse = (body: AddLtiSharedCourse): Promise<ApiResult<LtiSharedCourse>> =>
  callAdminApi({ method: 'POST', path: SHARED, body, shape: LtiSharedCourse });

export const changeSharedCourse = (
  id: string,
  body: ChangeLtiSharedCourse,
): Promise<ApiResult<LtiSharedCourse>> =>
  callAdminApi({ method: 'PATCH', path: one(id), body, shape: LtiSharedCourse });

export const removeSharedCourse = (id: string): Promise<ApiResult<null>> =>
  callAdminApi({ method: 'DELETE', path: one(id), shape: z.null() });

const visits = (id: string): string => `/from-other-lms/${encodeURIComponent(id)}`;

/** Both for somebody who has not signed in, so neither carries a session. */
export const startVisit = (id: string, body: StartLtiVisit) =>
  askPublic(`${visits(id)}/start`, LtiVisitStarted, body);
export const finishVisit = (id: string, body: FinishLtiVisit) =>
  askPublic(`${visits(id)}/finish`, LtiVisit, body);
