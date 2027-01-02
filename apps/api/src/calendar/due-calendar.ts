import { type DueCourse, type MyEventRow } from '@open-lms/db';
import { dueDayOf } from './due-day.js';
import { calendarText, type DayEntry, type SpanEntry } from './ics.js';

const NAME = 'Learning calendar';

function entryOf(course: DueCourse, web: string | undefined): DayEntry[] {
  const day = dueDayOf(course);
  if (day === null) {
    return [];
  }
  const url = web && `${web}/courses/${course.id}`;
  return [
    {
      uid: `${course.id}@due-dates`,
      day,
      title: `Due: ${course.title}`,
      // Not every calendar shows an entry's own link.
      ...(url && { url, description: `Open the course: ${url}` }),
    },
  ];
}

function eventEntry({ id, title, place, link, note, ...event }: MyEventRow): SpanEntry {
  const url = link === null ? undefined : new URL(link).href;
  const description = [note, url].filter(Boolean).join('\n\n');
  return {
    uid: `${id}@events`,
    title,
    allDay: event.allDay,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    revision: event.revision,
    ...(description !== '' && { description }),
    ...(place !== null && { place }),
    ...(url !== undefined && { url }),
  };
}

/** What is in someone's calendar: the courses they have to do, and the events for them. */
export interface InCalendar {
  courses: readonly DueCourse[];
  events?: readonly MyEventRow[];
}

/** That as an .ics file. `web` is where their LMS opens. */
export const learningCalendar = (
  { courses, events = [] }: InCalendar,
  web: string | undefined,
  at: Date,
): string =>
  calendarText({
    name: NAME,
    entries: [...courses.flatMap((course) => entryOf(course, web)), ...events.map(eventEntry)],
    at,
  });
