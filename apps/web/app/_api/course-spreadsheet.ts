import 'server-only';
import {
  SPREADSHEET_LIMITS,
  SpreadsheetCheckResponse,
  SpreadsheetImportResponse,
  SpreadsheetQuery,
} from '@open-lms/contracts';
import type { ApiCallContext } from './call';
import { forwardFile, refusedHere } from './forward-file';

const { bytes } = SPREADSHEET_LIMITS;

/** What an import of this file of courses would make. Nothing is saved. */
export const forwardCoursesCheck = (request: Request, context?: ApiCallContext) =>
  forwardFile(
    { path: '/courses/spreadsheet/check', shape: SpreadsheetCheckResponse, bytes },
    request,
    context,
  );

/** Makes the courses of the file as drafts, as the check showed them. */
export async function forwardCourses(request: Request, context?: ApiCallContext) {
  const asked = SpreadsheetQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!asked.success) {
    return refusedHere('validation_failed', 400);
  }
  return forwardFile(
    { path: '/courses/spreadsheet', query: asked.data, shape: SpreadsheetImportResponse, bytes },
    request,
    context,
  );
}
