import { and, eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type CalendarEventPart } from '../audit-calendar-events.js';
import { type PeopleActor } from '../people/types.js';
import { inSmallLetters, sameId } from '../same-id.js';
import { calendarEvents } from '../schema.js';
import { type Database } from '../sign-in.js';
import { audienceKey, holdAudience, keepAudience } from './audience.js';
import { changingEvents, refused } from './hold.js';
import { countComing, findCalendarEvent } from './read.js';
import {
  type CalendarEventOutcome,
  type CalendarEventRefused,
  type CalendarEventRow,
  type EventRights,
  type EventScope,
  type NewCalendarEvent,
} from './types.js';

const WHOLE_DAY_GRACE_MS = 12 * 60 * 60 * 1000;

type Given = Omit<NewCalendarEvent, 'audience'>;
const timesOf = ({ allDay, startsAt, endsAt, timeZone }: Given) =>
  [allDay, startsAt.getTime(), endsAt.getTime(), timeZone].join();
const placeOf = ({ place, link }: Given) => JSON.stringify([place, link]);

/** What another version changes of the words of an event, and when and where it is. */
export function changedParts(before: Given, given: Given): CalendarEventPart[] {
  const isSame = {
    title: before.title === given.title,
    time: timesOf(before) === timesOf(given),
    where: placeOf(before) === placeOf(given),
    note: before.note === given.note,
  };
  return (Object.keys(isSame) as (keyof typeof isSame)[]).filter((part) => !isSame[part]);
}

/** What a save changes of an event. */
function partsChanged(before: CalendarEventRow, given: NewCalendarEvent): CalendarEventPart[] {
  const isForTheSame = audienceKey(before.audience) === audienceKey(given.audience);
  return [...changedParts(before, given), ...(isForTheSame ? [] : ['audience' as const])];
}

/** The same rule as `notOver`, for an event that is not stored yet. */
const isOver = ({ allDay, endsAt }: Given): boolean =>
  endsAt.getTime() + (allDay ? WHOLE_DAY_GRACE_MS : 0) <= Date.now();

const columnsOf = ({ audience, ...words }: NewCalendarEvent) => ({
  title: words.title,
  allDay: words.allDay,
  startsAt: words.startsAt,
  endsAt: words.endsAt,
  timeZone: words.timeZone,
  place: words.place,
  link: words.link,
  note: words.note,
  audience: audience.kind,
  courseId: audience.kind === 'course' ? audience.courseId : null,
});

/** Why the event cannot be as it is given, or nothing. */
async function whyNot(
  tx: Transaction,
  { organisationId, all }: EventScope,
  { audience }: NewCalendarEvent,
): Promise<CalendarEventRefused | undefined> {
  if (!all && audience.kind !== 'course') {
    return refused('not_allowed');
  }
  return (await holdAudience(tx, organisationId, audience)) ? undefined : refused('no_audience');
}

async function saved(
  tx: Transaction,
  { organisationId }: EventScope,
  id: string,
): Promise<CalendarEventOutcome> {
  const event = await findCalendarEvent(tx, { organisationId, all: true }, id);
  return event ? { ok: true, event } : refused('not_found');
}

export interface CreateEvent {
  /** The same for each try, so a lost answer never makes two. */
  id: string;
  /** How many may be still to come. */
  limit: number;
  event: NewCalendarEvent;
}

/** Adds an event. Asked again with the same `id`, it answers with the one already made. */
export const createCalendarEvent = (
  db: Database,
  actor: PeopleActor,
  rights: EventRights,
  { id: sent, limit, event }: CreateEvent,
): Promise<CalendarEventOutcome> =>
  changingEvents(db, actor, rights, async (tx, scope) => {
    const { organisationId } = scope;
    const id = sameId('calendar-event', organisationId, actor.id, inSmallLetters(sent));
    const made = await findCalendarEvent(tx, scope, id);
    if (made) {
      const isSame = made.revision > 0 || partsChanged(made, event).length === 0;
      return isSame ? { ok: true, event: made } : refused('made_otherwise');
    }
    const why = await whyNot(tx, scope, event);
    if (why) {
      return why;
    }
    if (!isOver(event) && (await countComing(tx, organisationId)) >= limit) {
      return refused('too_many');
    }
    await tx.insert(calendarEvents).values({ id, organisationId, ...columnsOf(event) });
    await keepAudience(tx, organisationId, id, event.audience);
    await recordAudit(tx, actor, { action: 'calendar_event.created', targetId: id, details: {} });
    return saved(tx, scope, id);
  });

/** The event as its sender saw it, or why it is not. */
async function seenEvent(
  tx: Transaction,
  scope: EventScope,
  { id, revision }: { id: string; revision: number },
): Promise<{ ok: true; event: CalendarEventRow } | CalendarEventRefused> {
  const event = await findCalendarEvent(tx, scope, id);
  if (!event) {
    return refused('not_found');
  }
  return event.revision === revision ? { ok: true, event } : refused('changed');
}

const oneOf = (organisationId: string, id: string) =>
  and(eq(calendarEvents.id, id), eq(calendarEvents.organisationId, organisationId));

/** Changes an event as its sender saw it. Asking for what is there already is no change. */
export const changeCalendarEvent = (
  db: Database,
  actor: PeopleActor,
  rights: EventRights,
  { event, ...asked }: { id: string; revision: number; limit: number; event: NewCalendarEvent },
): Promise<CalendarEventOutcome> =>
  changingEvents(db, actor, rights, async (tx, scope) => {
    const seen = await seenEvent(tx, scope, asked);
    if (!seen.ok) {
      return seen;
    }
    const why = await whyNot(tx, scope, event);
    if (why) {
      return why;
    }
    const changed = partsChanged(seen.event, event);
    if (changed.length === 0) {
      return seen;
    }
    const { organisationId } = scope;
    const { id, revision } = asked;
    const comesBack = isOver(seen.event) && !isOver(event);
    if (comesBack && (await countComing(tx, organisationId)) >= asked.limit) {
      return refused('too_many');
    }
    await tx
      .update(calendarEvents)
      .set({ ...columnsOf(event), revision: revision + 1 })
      .where(oneOf(organisationId, id));
    await keepAudience(tx, organisationId, id, event.audience);
    const details = { changed };
    await recordAudit(tx, actor, { action: 'calendar_event.changed', targetId: id, details });
    return saved(tx, scope, id);
  });

export const deleteCalendarEvent = (
  db: Database,
  actor: PeopleActor,
  rights: EventRights,
  asked: { id: string; revision: number },
): Promise<{ ok: true } | CalendarEventRefused> =>
  changingEvents<{ ok: true }>(db, actor, rights, async (tx, scope) => {
    const seen = await seenEvent(tx, scope, asked);
    if (!seen.ok) {
      return seen;
    }
    await tx.delete(calendarEvents).where(oneOf(scope.organisationId, asked.id));
    const details = { name: seen.event.title };
    await recordAudit(tx, actor, { action: 'calendar_event.deleted', targetId: asked.id, details });
    return { ok: true };
  });
