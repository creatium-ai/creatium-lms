import {
  CALENDAR_ASK_AUDIENCE,
  CALENDAR_EVENT_LIMITS,
  CalendarEvent,
  CalendarEventParams,
  CalendarEvents,
  CalendarEventSeen,
  CalendarEventsQuery,
  ChangeCalendarEventBody,
  NewCalendarEventBody,
} from '@open-lms/contracts';
import {
  changeCalendarEvent,
  createCalendarEvent,
  deleteCalendarEvent,
  listCalendarEvents,
  type CalendarEventOutcome,
  type CalendarEventRefusal,
  type CalendarEventRow,
  type Database,
  type EventRights,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const EVENTS = '/calendar-events';
const EVENT = '/calendar-events/:id';
/** Whoever manages courses plans for the people of a course. */
const access = 'courses.manage';
/** Whoever may write to everybody may plan for everybody, and for groups and teams. */
export const FOR_ALL = 'platform.manage';

export const EVENT_RIGHTS: EventRights = {
  plan: peoplePolicy(access),
  planForAll: peoplePolicy(FOR_ALL).mayAct,
};
const { coming: limit, past } = CALENDAR_EVENT_LIMITS;

const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);

const REFUSALS: Record<CalendarEventRefusal, () => ApiError> = {
  not_allowed: () => new ApiError('forbidden', 'You can add events for the people of a course'),
  not_found: () => new ApiError('not_found', 'There is no such event'),
  no_audience: conflict('A group, team or course of this event is gone', 'body.audience'),
  ask_audience: conflict('Say who the new events are for', CALENDAR_ASK_AUDIENCE),
  too_many: conflict(`You can have up to ${limit} events to come`, 'limit'),
  made_otherwise: conflict('This event was added already, but not like this', 'body.id'),
  changed: conflict('Someone else changed this event, so nothing was saved', 'body.revision'),
  busy: conflict('Someone else is changing the calendar right now. Try again.'),
};

export const eventRefusal = (refused: CalendarEventRefusal): ApiError => REFUSALS[refused]();

const scopeOf = ({ organisationId, permissions }: Principal) => ({
  organisationId,
  all: permissions.includes(FOR_ALL),
});

/** With its times as text, as every answer has them. */
export const withTimes = <T extends { startsAt: Date; endsAt: Date }>(event: T) => ({
  ...event,
  startsAt: event.startsAt.toISOString(),
  endsAt: event.endsAt.toISOString(),
});

const toEvent = (event: CalendarEventRow): CalendarEvent => withTimes(event);

function eventOr(outcome: CalendarEventOutcome): CalendarEvent {
  if (!outcome.ok) {
    throw eventRefusal(outcome.refused);
  }
  return toEvent(outcome.event);
}

const given = <T extends { startsAt: string; endsAt: string }>(body: T) => ({
  ...body,
  startsAt: new Date(body.startsAt),
  endsAt: new Date(body.endsAt),
});

function registerEvents(api: Api, db: () => Database): void {
  /** Without `platform.manage`, only the events for the people of one course. */
  api.route({
    method: 'get',
    path: EVENTS,
    access,
    query: CalendarEventsQuery,
    response: CalendarEvents,
    handler: async ({ principal, query: { when } }) => {
      const isPast = when === 'past';
      const asked = { past: isPast, limit: isPast ? past : limit };
      const events = await listCalendarEvents(db(), scopeOf(principal), asked);
      return { items: events.map(toEvent) };
    },
  });

  api.route({
    method: 'post',
    path: EVENTS,
    access,
    body: NewCalendarEventBody,
    response: CalendarEvent,
    status: 201,
    handler: async ({ principal, requestId, body: { id, ...event } }) => {
      const asked = { id, limit, event: given(event) };
      const actor = actorOf(principal, requestId);
      return eventOr(await createCalendarEvent(db(), actor, EVENT_RIGHTS, asked));
    },
  });
}

function registerEvent(api: Api, db: () => Database): void {
  api.route({
    method: 'put',
    path: EVENT,
    access,
    params: CalendarEventParams,
    body: ChangeCalendarEventBody,
    response: CalendarEvent,
    handler: async ({ principal, requestId, params, body: { revision, ...event } }) => {
      const asked = { id: params.id, revision, limit, event: given(event) };
      const actor = actorOf(principal, requestId);
      return eventOr(await changeCalendarEvent(db(), actor, EVENT_RIGHTS, asked));
    },
  });

  api.route({
    method: 'delete',
    path: EVENT,
    access,
    params: CalendarEventParams,
    query: CalendarEventSeen,
    response: z.null(),
    status: 204,
    handler: async ({ principal, requestId, params, query: { revision } }) => {
      const asked = { id: params.id, revision };
      const actor = actorOf(principal, requestId);
      const outcome = await deleteCalendarEvent(db(), actor, EVENT_RIGHTS, asked);
      if (!outcome.ok) {
        throw eventRefusal(outcome.refused);
      }
      return null;
    },
  });
}

/** The company's own events, for those who plan them. */
export function registerCalendarEventRoutes(api: Api, db: () => Database): void {
  registerEvents(api, db);
  registerEvent(api, db);
}
