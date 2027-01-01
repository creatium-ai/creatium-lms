import 'server-only';
import {
  GiveCoursesCheckResponse,
  GiveCoursesResponse,
  type GiveCoursesBody,
  type GiveCoursesCheckBody,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const PATH = '/enrolments/several';
// Up to ten thousand enrollments are counted or saved in one go.
const TIMEOUT_MS = 60_000;

/** What giving these courses to these people would do. Nothing is saved. */
export const checkGiveCourses = (
  body: GiveCoursesCheckBody,
): Promise<ApiResult<GiveCoursesCheckResponse>> =>
  callAdminApi({
    method: 'POST',
    path: `${PATH}/check`,
    body,
    shape: GiveCoursesCheckResponse,
    timeoutMs: TIMEOUT_MS,
  });

/** Gives them all, or none when something changed since the check. */
export const giveCourses = (body: GiveCoursesBody): Promise<ApiResult<GiveCoursesResponse>> =>
  callAdminApi({
    method: 'POST',
    path: PATH,
    body,
    shape: GiveCoursesResponse,
    timeoutMs: TIMEOUT_MS,
  });
