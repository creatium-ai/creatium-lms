import 'server-only';
import {
  CalendarEventParams,
  CalendarEventSeen,
  ChangeCalendarEventBody,
  NewCalendarEventBody,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../_api/admin-call';
import { changeEvent, createEvent, deleteEvent } from '../../../../_api/calendar-events';
import { CALENDAR_PATH } from '../_copy';
import type { EventReason } from '../_reasons';

export interface Refused {
  kind: 'refused';
  reason: EventReason;
  /** The API's reference for an error, for support. */
  requestId: string | null;
}
export type Result = { kind: 'saved' } | Refused;

const refused = (reason: EventReason, requestId: string | null = null): Refused => ({
  kind: 'refused',
  reason,
  requestId,
});

const REASONS: Readonly<Record<ApiFailure['kind'], EventReason>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'not_allowed',
  not_found: 'gone',
  conflict: 'busy',
  invalid: 'failed',
  too_broad: 'failed',
  unavailable: 'unreachable',
  // The API said yes, so the change may have been made.
  unreadable: 'unreachable',
  error: 'failed',
};
const CONFLICTS: Readonly<Record<string, EventReason>> = {
  limit: 'full',
  'body.revision': 'moved',
  'body.id': 'made_otherwise',
  'body.audience': 'no_audience',
};

function whyNot(failure: ApiFailure): Refused {
  const paths = 'paths' in failure ? (failure.paths ?? []) : [];
  const named = failure.kind === 'conflict' ? paths.flatMap((path) => CONFLICTS[path] ?? []) : [];
  const requestId = failure.kind === 'error' ? failure.requestId : null;
  return refused(named[0] ?? REASONS[failure.kind], requestId);
}

async function sent(call: Promise<ApiResult<unknown>> | null): Promise<Result> {
  if (call === null) {
    return refused('failed');
  }
  const answer = await call;
  if (!answer.ok) {
    return whyNot(answer);
  }
  revalidatePath(CALENDAR_PATH);
  return { kind: 'saved' };
}

function send(id: unknown, input: unknown): Promise<ApiResult<unknown>> | null {
  if (id === null) {
    const body = NewCalendarEventBody.safeParse(input);
    return body.success ? createEvent(body.data) : null;
  }
  const params = CalendarEventParams.safeParse({ id });
  const body = ChangeCalendarEventBody.safeParse(input);
  return params.success && body.success ? changeEvent(params.data.id, body.data) : null;
}

/** Adds an event, without an `id`, or changes one. */
export const saveEvent = (id: unknown, input: unknown): Promise<Result> => sent(send(id, input));

/** Deletes an event as it was shown. */
export function removeEvent(id: unknown, revision: unknown): Promise<Result> {
  const params = CalendarEventParams.safeParse({ id });
  const seen = CalendarEventSeen.safeParse({ revision: String(revision) });
  return sent(
    params.success && seen.success ? deleteEvent(params.data.id, seen.data.revision) : null,
  );
}
