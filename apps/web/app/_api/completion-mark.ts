import 'server-only';
import {
  Enrolment,
  type EnrolmentParams,
  type MarkCompleteBody,
  type UndoCompletionBody,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const pathOf = ({ courseId, userId }: EnrolmentParams): string =>
  `/courses/${courseId}/enrolments/${userId}/completion`;

/** Marks a course as completed by hand for one person. Refused if `was` does not stand now. */
export const markCompleted = (
  who: EnrolmentParams,
  body: MarkCompleteBody,
): Promise<ApiResult<Enrolment>> =>
  callAdminApi({ method: 'PUT', path: pathOf(who), body, shape: Enrolment });

/**
 * Takes the mark back, and only the one that was seen. What the person completed themselves is
 * never touched.
 */
export const takeBackMark = (
  who: EnrolmentParams,
  was: UndoCompletionBody['was'],
): Promise<ApiResult<Enrolment>> =>
  callAdminApi({ method: 'DELETE', path: pathOf(who), body: { was }, shape: Enrolment });
