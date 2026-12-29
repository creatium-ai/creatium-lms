// The person's calendar link, and the calendar it opens without a sign-in, by the real API's rules.
import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CALENDAR_FILE_TYPE,
  NewCalendarLinkBody,
  type CalendarLink,
  type NewCalendarLink,
} from '@open-lms/contracts';
import { NOT_VALID, ok, type Answer } from './learning.ts';
import type { Session } from './sessions.ts';

const WEB_URL = process.env.LMS_WEB_URL ?? `http://localhost:${process.env.E2E_WEB_PORT ?? 3000}`;
const PATH = /^\/calendar\/([^/]+)$/;
const CHANGED: Answer = { ok: false, failure: { status: 412, code: 'precondition_failed' } };

/** Whose calendar each key opens. The real API keeps a digest only. */
const owners = new Map<string, Session>();

function forget(session: Session): void {
  for (const [key, owner] of owners) {
    if (owner === session) {
      owners.delete(key);
    }
  }
}

const readCalendarLink = ({ calendarSince }: Session): Answer =>
  ok<CalendarLink>({ since: calendarSince });

export function answerCalendarLink(session: Session): Answer {
  if (session.failCalendar > 0) {
    session.failCalendar -= 1;
    return { ok: false, failure: { status: 500, code: 'internal' } };
  }
  return readCalendarLink(session);
}

export function makeCalendarLink(session: Session, input: unknown): Answer {
  const body = NewCalendarLinkBody.safeParse(input);
  if (!body.success) {
    return NOT_VALID;
  }
  if (body.data.replaces !== session.calendarSince) {
    return CHANGED;
  }
  forget(session);
  const key = randomBytes(32).toString('base64url');
  owners.set(key, session);
  const since = new Date().toISOString();
  session.calendarSince = since;
  return ok<NewCalendarLink>({ since, url: `${WEB_URL}/learner-api/calendar/${key}.ics` });
}

export function endCalendarLink(session: Session): Answer {
  forget(session);
  session.calendarSince = null;
  return readCalendarLink(session);
}

const calendarOf = ({ enrolments }: Session): string =>
  [
    'BEGIN:VCALENDAR',
    ...enrolments
      .filter(({ dueAt, completedAt }) => dueAt && !completedAt)
      .map(({ course }) => `SUMMARY:Due: ${course.title}`),
    'END:VCALENDAR',
    '',
  ].join('\r\n');

/** Answers the calendar behind a key. False for any other address. */
export function answerCalendar(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
  const key = req.method === 'GET' ? PATH.exec(url.pathname)?.[1] : undefined;
  if (key === undefined) {
    return false;
  }
  const session = owners.get(key);
  if (session) {
    res.writeHead(200, { 'content-type': `${CALENDAR_FILE_TYPE}; charset=utf-8` });
    res.end(calendarOf(session));
  } else {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'not_found', message: 'mock', requestId: 'mock' } }));
  }
  return true;
}
