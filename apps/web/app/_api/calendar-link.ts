import 'server-only';
import { CalendarLink, NewCalendarLink, NewCalendarLinkBody } from '@open-lms/contracts';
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

/** A new link, readable this once, in place of the one that `input` names. */
export async function makeCalendarLink(
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<NewCalendarLink>> {
  const body = NewCalendarLinkBody.safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  return callApi({ method: 'POST', path: PATH, body: body.data, shape: NewCalendarLink }, context);
}

export const endCalendarLink = (context?: ApiCallContext): Promise<ApiResult<CalendarLink>> =>
  callApi({ method: 'DELETE', path: PATH, shape: CalendarLink }, context);
