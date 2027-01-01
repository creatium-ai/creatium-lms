// The company's own events, by the real API's paths, permissions and conflicts. Everyone who signs
// in within one test shares one list. There is none at first. An event for groups, teams or a
// course reaches everybody here: who is in them is a matter of the real API.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ChangeCalendarEventBody,
  NewCalendarEventBody,
  type CalendarAudience,
  type CalendarEvent,
  type MyCalendarEntry,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { answerCalendarImport, isCalendarImport } from './calendar-import.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { sessionFor } from './sessions.ts';

export type Kept = CalendarEvent & { sent: string };

const EVENTS = '/calendar-events';
const MINE = '/me/calendar';
const lists = new Map<string, Kept[]>();
const ok = (body: unknown, status = 200): Answer => ({ status, body });
const at = (path: string) => [{ path, message: 'mock' }];
const invalid = (): Answer => failure('validation_failed', at('body'));
const shown = ({ sent: _sent, ...event }: Kept): CalendarEvent => event;

function listOf(token: string): Kept[] {
  const key = keyOf(token);
  const list = lists.get(key) ?? [];
  lists.set(key, list);
  return list;
}

const named = (id: string) => ({ id, name: 'Chosen here' });
export function audienceOf(audience: CalendarAudience): CalendarEvent['audience'] {
  if (audience.kind === 'everyone') {
    return audience;
  }
  return audience.kind === 'course'
    ? { kind: audience.kind, course: named(audience.courseId) }
    : {
        kind: audience.kind,
        groups: audience.groupIds.map(named),
        units: audience.unitIds.map(named),
      };
}

function create(list: Kept[], forAll: boolean, body: unknown): Answer {
  const input = NewCalendarEventBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { id: sent, audience, ...given } = input.data;
  if (!forAll && audience.kind !== 'course') {
    return failure('forbidden');
  }
  const made = list.find((event) => event.sent === sent);
  if (made) {
    return ok(shown(made), 201);
  }
  const more = { id: randomUUID(), sent, revision: 0, audience: audienceOf(audience) };
  const event: Kept = { ...given, ...more };
  list.push(event);
  return ok(shown(event), 201);
}

function change(event: Kept, body: unknown): Answer {
  const input = ChangeCalendarEventBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { revision, audience, ...given } = input.data;
  if (revision !== event.revision) {
    return failure('conflict', at('body.revision'));
  }
  Object.assign(event, given, { revision: revision + 1, audience: audienceOf(audience) });
  return ok(shown(event));
}

const isOver = ({ endsAt }: CalendarEvent): boolean => Date.parse(endsAt) <= Date.now();
const byStart = (a: CalendarEvent, b: CalendarEvent): number =>
  a.startsAt.localeCompare(b.startsAt);

async function answerPlanner(req: IncomingMessage, token: string, url: URL): Promise<Answer> {
  const held = permissionsNow(token);
  if (!held.includes('courses.manage')) {
    return failure('forbidden');
  }
  const forAll = held.includes('platform.manage');
  const all = listOf(token);
  if (isCalendarImport(url.pathname)) {
    return forAll ? answerCalendarImport(req, all, url) : failure('forbidden');
  }
  const mine = all.filter(({ audience }) => forAll || audience.kind === 'course');
  const id = url.pathname.slice(EVENTS.length + 1);
  if (id === '') {
    const past = url.searchParams.get('when') === 'past';
    return req.method === 'POST'
      ? create(all, forAll, await readJson(req))
      : ok({
          items: mine
            .filter((event) => isOver(event) === past)
            .toSorted(byStart)
            .map(shown),
        });
  }
  const event = mine.find((one) => one.id === id);
  if (!event) {
    return failure('not_found');
  }
  if (req.method === 'PUT') {
    return change(event, await readJson(req));
  }
  if (url.searchParams.get('revision') !== String(event.revision)) {
    return failure('conflict', at('body.revision'));
  }
  all.splice(all.indexOf(event), 1);
  return { status: 204, body: null };
}

function answerMine(token: string): Answer {
  const due = (sessionFor(token)?.enrolments ?? []).flatMap(
    ({ course, dueAt, completedAt }): MyCalendarEntry[] =>
      dueAt && !completedAt
        ? [{ kind: 'due', id: course.id, title: course.title, day: dueAt.slice(0, 10) }]
        : [],
  );
  const events = listOf(token)
    .filter((event) => !isOver(event))
    .map((event): MyCalendarEntry => {
      const { id, title, allDay, startsAt, endsAt, place, link, note } = event;
      return { kind: 'event', id, title, allDay, startsAt, endsAt, place, link, note };
    });
  return ok({ items: [...due, ...events] });
}

export const isCalendarEventsPath = (path: string): boolean =>
  path === MINE || path === EVENTS || path.startsWith(`${EVENTS}/`);

export async function answerCalendarEvents(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const who = whoCalls(req);
  if (!('token' in who)) {
    send(res, personaFailure(who));
    return;
  }
  send(
    res,
    url.pathname === MINE ? answerMine(who.token) : await answerPlanner(req, who.token, url),
  );
}
