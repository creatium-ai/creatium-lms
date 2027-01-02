import 'server-only';
import {
  BulkDueCheck,
  BulkDueSaved,
  type BulkDueBody,
  type BulkDueCheckBody,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const pathOf = (courseId: string): string => `/courses/${encodeURIComponent(courseId)}/due-dates`;

/** How many people another due date would change, and how many keep theirs. Changes nothing. */
export const checkDueDates = (
  courseId: string,
  body: BulkDueCheckBody,
): Promise<ApiResult<BulkDueCheck>> =>
  callAdminApi({ method: 'POST', path: `${pathOf(courseId)}/check`, body, shape: BulkDueCheck });

/** Changes the due date of all of them, or of nobody when they are not what the check said. */
export const changeDueDates = (
  courseId: string,
  body: BulkDueBody,
): Promise<ApiResult<BulkDueSaved>> =>
  callAdminApi({ method: 'POST', path: pathOf(courseId), body, shape: BulkDueSaved });
