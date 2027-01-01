import { policy } from '../../__tests__/people.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { changeCalendarEvent, createCalendarEvent } from '../change.js';
import { type CalendarEventRow, type EventRights, type NewCalendarEvent } from '../types.js';

/** In these tests an IT admin plans for everybody, and an author for the people of a course. */
export const RIGHTS: EventRights = {
  plan: policy('courses'),
  planForAll: (roles) => roles.includes('it_admin'),
};
export const LIMIT = 3;
export const at = (days: number, hour = 9): Date => {
  const day = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  day.setUTCHours(hour, 0, 0, 0);
  return day;
};

export const newEvent = (more: Partial<NewCalendarEvent> = {}): NewCalendarEvent => ({
  title: 'Town hall',
  allDay: false,
  startsAt: at(2),
  endsAt: at(2, 10),
  timeZone: 'Europe/Berlin',
  place: 'Hall A',
  link: null,
  note: null,
  audience: { kind: 'everyone' },
  ...more,
});

export async function madeEvent(
  db: TestDb,
  actor: PeopleActor,
  more: Partial<NewCalendarEvent> = {},
): Promise<CalendarEventRow> {
  const asked = { id: crypto.randomUUID(), limit: LIMIT, event: newEvent(more) };
  const made = await createCalendarEvent(db, actor, RIGHTS, asked);
  if (!made.ok) {
    throw new Error(made.refused);
  }
  return made.event;
}

/** Saves the event as it was read, with these changes. */
export const save = (
  db: TestDb,
  actor: PeopleActor,
  { id, revision }: Pick<CalendarEventRow, 'id' | 'revision'>,
  changes: Partial<NewCalendarEvent>,
) =>
  changeCalendarEvent(db, actor, RIGHTS, { id, revision, limit: LIMIT, event: newEvent(changes) });
