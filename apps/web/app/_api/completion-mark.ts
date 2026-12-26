import 'server-only';
import { Enrolment, type EnrolmentParams, type MarkCompleteBody } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const pathOf = ({ courseId, userId }: EnrolmentParams): string =>
  `/courses/${courseId}/enrolments/${userId}/completion`;

/** Marks a course as completed by hand for one person. */
export const markCompleted = (
  who: EnrolmentParams,
  body: MarkCompleteBody,
): Promise<ApiResult<Enrolment>> =>
  callAdminApi({ method: 'PUT', path: pathOf(who), body, shape: Enrolment });

/** Takes the mark back. What the person completed themselves is never touched. */
export const takeBackMark = (who: EnrolmentParams): Promise<ApiResult<Enrolment>> =>
  callAdminApi({ method: 'DELETE', path: pathOf(who), shape: Enrolment });
