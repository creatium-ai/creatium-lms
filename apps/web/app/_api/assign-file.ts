import 'server-only';
import {
  ASSIGN_FILE_LIMITS,
  AssignFileCheckResponse,
  AssignFileQuery,
  AssignFileResponse,
} from '@open-lms/contracts';
import type { ApiCallContext } from './call';
import { forwardFile, refusedHere } from './forward-file';

const { bytes } = ASSIGN_FILE_LIMITS;

/** What saving this file of assignments would do. Nothing is saved. */
export const forwardAssignCheck = (request: Request, context?: ApiCallContext) =>
  forwardFile(
    { path: '/enrolments/spreadsheet/check', shape: AssignFileCheckResponse, bytes },
    request,
    context,
  );

/** Assigns the courses of the file, as the check showed it. */
export async function forwardAssign(request: Request, context?: ApiCallContext) {
  const asked = AssignFileQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!asked.success) {
    return refusedHere('validation_failed', 400);
  }
  return forwardFile(
    { path: '/enrolments/spreadsheet', query: asked.data, shape: AssignFileResponse, bytes },
    request,
    context,
  );
}
