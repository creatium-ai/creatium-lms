import type { CalendarAudience, CalendarEvent } from '@open-lms/contracts';
import { lastDayOf, utcDay } from '../../../../_ui/event-time';
import { hourLater, localOf } from './zones';

export interface Chosen {
  kind: 'group' | 'unit';
  id: string;
  name: string;
}

/** An event as it stands in the form. Times are what the clocks in its zone show. */
export interface EventDraft {
  title: string;
  allDay: boolean;
  starts: string;
  ends: string;
  /** The first and the last of whole days. */
  first: string;
  last: string;
  zone: string;
  place: string;
  link: string;
  note: string;
  who: CalendarAudience['kind'];
  chosen: readonly Chosen[];
  course: { id: string; title: string } | null;
}

/** Someone without the right to plan for everybody starts with the people of a course. */
export const emptyDraft = (zone: string, forAll: boolean): EventDraft => ({
  ...{ title: '', allDay: false, starts: '', ends: '', first: '', last: '', zone },
  ...{ place: '', link: '', note: '', who: forAll ? 'everyone' : 'course' },
  ...{ chosen: [], course: null },
});

function audienceOf({ audience }: CalendarEvent): Pick<EventDraft, 'who' | 'chosen' | 'course'> {
  if (audience.kind === 'everyone') {
    return { who: audience.kind, chosen: [], course: null };
  }
  if (audience.kind === 'course') {
    const { id, name: title } = audience.course;
    return { who: audience.kind, chosen: [], course: { id, title } };
  }
  const chosen = [
    ...audience.groups.map((group) => ({ ...group, kind: 'group' as const })),
    ...audience.units.map((unit) => ({ ...unit, kind: 'unit' as const })),
  ];
  return { who: audience.kind, chosen, course: null };
}

const timesOf = ({ startsAt, endsAt, allDay, timeZone }: CalendarEvent) =>
  allDay
    ? { starts: '', ends: '', first: utcDay(startsAt), last: lastDayOf(endsAt) }
    : { starts: localOf(startsAt, timeZone), ends: localOf(endsAt, timeZone), first: '', last: '' };

export function draftOf(event: CalendarEvent): EventDraft {
  const { title, allDay, timeZone: zone, place, link, note } = event;
  const words = { place: place ?? '', link: link ?? '', note: note ?? '' };
  return { title, allDay, zone, ...words, ...timesOf(event), ...audienceOf(event) };
}

const dayOf = (local: string): string => local.slice(0, 'YYYY-MM-DD'.length);

/** A first start brings an end along, and the days stay when the switch is turned. */
export function changed(now: EventDraft, change: Partial<EventDraft>): EventDraft {
  const next = { ...now, ...change };
  if (change.starts && now.ends === '') {
    next.ends = hourLater(change.starts);
  }
  if (change.first && now.last === '') {
    next.last = change.first;
  }
  if (change.allDay && now.first === '') {
    next.first = dayOf(now.starts);
    next.last = dayOf(now.ends);
  }
  return next;
}
