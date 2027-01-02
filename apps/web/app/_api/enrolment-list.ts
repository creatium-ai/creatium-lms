import 'server-only';
import {
  AssignFileQuery,
  ENROLMENT_LIST_LIMITS,
  ENROLMENT_LIST_TYPE,
  EnrolmentListCheckResponse,
  EnrolmentListResponse,
} from '@open-lms/contracts';
import type { ApiCallContext } from './call';
import { forwardFile, refusedHere } from './forward-file';

const FILE = { bytes: ENROLMENT_LIST_LIMITS.bytes, type: ENROLMENT_LIST_TYPE };

/** What saving this list of another system would do. Nothing is saved. */
export const forwardListCheck = (request: Request, context?: ApiCallContext) =>
  forwardFile(
    { ...FILE, path: '/enrolments/list/check', shape: EnrolmentListCheckResponse },
    request,
    context,
  );

/** Makes the changes of the list, as the check showed them. */
export async function forwardList(request: Request, context?: ApiCallContext) {
  const asked = AssignFileQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!asked.success) {
    return refusedHere('validation_failed', 400);
  }
  return forwardFile(
    { ...FILE, path: '/enrolments/list', query: asked.data, shape: EnrolmentListResponse },
    request,
    context,
  );
}
