import 'server-only';
import {
  CALENDAR_IMPORT_LIMITS,
  CALENDAR_MEDIA_TYPE,
  CalendarImportCheck,
  CalendarImportCheckQuery,
  CalendarImportDone,
  CalendarImportQuery,
} from '@open-lms/contracts';
import type { ApiCallContext } from './call';
import { forwardFile, refusedHere } from './forward-file';

const IMPORT = '/calendar-events/import';
const FILE = { bytes: CALENDAR_IMPORT_LIMITS.bytes, type: CALENDAR_MEDIA_TYPE };

const askedOf = (request: Request) => Object.fromEntries(new URL(request.url).searchParams);

/** What a calendar file would do. Nothing is changed. */
export async function forwardCalendarCheck(request: Request, context?: ApiCallContext) {
  const asked = CalendarImportCheckQuery.safeParse(askedOf(request));
  if (!asked.success) {
    return refusedHere('validation_failed', 400);
  }
  const call = { ...FILE, path: `${IMPORT}/check`, query: asked.data, shape: CalendarImportCheck };
  return forwardFile(call, request, context);
}

/** Does what the check of the same file showed. */
export async function forwardCalendarImport(request: Request, context?: ApiCallContext) {
  const asked = CalendarImportQuery.safeParse(askedOf(request));
  if (!asked.success) {
    return refusedHere('validation_failed', 400);
  }
  const { audience, ...rest } = asked.data;
  const query = { ...rest, ...(audience && { audience: JSON.stringify(audience) }) };
  return forwardFile({ ...FILE, path: IMPORT, query, shape: CalendarImportDone }, request, context);
}
