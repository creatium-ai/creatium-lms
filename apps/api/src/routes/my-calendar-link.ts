import { CalendarLink, NewCalendarLink, NewCalendarLinkBody } from '@open-lms/contracts';
import { calendarLinkSince, endCalendarLink, saveCalendarLink, type Database } from '@open-lms/db';
import { calendarUrl } from '../calendar/link.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { newLinkSecret } from '../invites/link.js';
import { actorOf, refusalOf } from '../people/answer.js';

const PATH = '/me/calendar-link';

function knownOrigin(webOrigin: string | undefined): string {
  if (webOrigin === undefined) {
    throw new ApiError(
      'conflict',
      'This install has not been told its web address (LMS_WEB_URL), so no calendar link can be made',
      [{ path: 'webAddress', message: 'not set' }],
    );
  }
  return webOrigin;
}

function registerMaking(api: Api, db: () => Database, webOrigin: string | undefined): void {
  /** A new address, answered this once, in place of the one the person was shown. */
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    body: NewCalendarLinkBody,
    response: NewCalendarLink,
    errors: ['conflict', 'precondition_failed'],
    handler: async ({ body, principal, requestId, log }) => {
      const origin = knownOrigin(webOrigin);
      const secret = newLinkSecret();
      const saved = await saveCalendarLink(db(), actorOf(principal, requestId), {
        keyHash: secret.hash,
        replaces: body.replaces === null ? null : new Date(body.replaces),
      });
      if (saved === 'deactivated') {
        throw refusalOf(saved);
      }
      if (saved === 'changed') {
        throw new ApiError('precondition_failed', 'The calendar link is not the one you have seen');
      }
      log({ level: 'info', msg: 'calendar link made', renewed: saved.renewed });
      return { since: saved.createdAt.toISOString(), url: calendarUrl(origin, secret) };
    },
  });
}

function registerReadAndEnd(api: Api, db: () => Database): void {
  /** Since when the caller's calendar app may read their due dates. Never the address itself. */
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    response: CalendarLink,
    handler: async ({ principal }) => {
      const { id: userId, organisationId } = principal;
      const since = await calendarLinkSince(db(), { userId, organisationId });
      return { since: since?.toISOString() ?? null };
    },
  });

  /** Turns the address off for good. */
  api.route({
    method: 'delete',
    path: PATH,
    access: 'signed-in',
    whileMoveFinishes: true,
    response: CalendarLink,
    handler: async ({ principal, requestId, log }) => {
      if (await endCalendarLink(db(), actorOf(principal, requestId))) {
        log({ level: 'info', msg: 'calendar link ended' });
      }
      return { since: null };
    },
  });
}

// Every route acts on the caller only: whose link it is comes from the token, never from the input.
export function registerMyCalendarLinkRoutes(
  api: Api,
  db: () => Database,
  webOrigin: string | undefined,
): void {
  registerReadAndEnd(api, db);
  registerMaking(api, db, webOrigin);
}
