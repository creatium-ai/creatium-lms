import 'server-only';
import { CalendarLink, NewCalendarLink } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const PATH = '/me/calendar-link';
const NOT_FOUND = 404;

/** Since when the person's calendar app may read their due dates. Undefined: an API from before it. */
export async function readCalendarLink(
  context?: ApiCallContext,
): Promise<ApiResult<CalendarLink | undefined>> {
  const result = await callApi({ method: 'GET', path: PATH, shape: CalendarLink }, context);
  return !result.ok && result.failure.status === NOT_FOUND ? { ok: true, data: undefined } : result;
}

/** A new link, readable this once. The one before stops working. */
export const makeCalendarLink = (context?: ApiCallContext): Promise<ApiResult<NewCalendarLink>> =>
  callApi({ method: 'POST', path: PATH, shape: NewCalendarLink }, context);

export const endCalendarLink = (context?: ApiCallContext): Promise<ApiResult<CalendarLink>> =>
  callApi({ method: 'DELETE', path: PATH, shape: CalendarLink }, context);
