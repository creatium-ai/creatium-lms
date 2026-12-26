import { soonestDueAt } from '@open-lms/contracts';
import { type DueCourse } from '@open-lms/db';
import { calendarText, type DayEntry } from './ics.js';

const NAME = 'Course due dates';

/** The days are written in UTC, as on the page of the course. */
const utcDay = (at: string): string => at.slice(0, 'YYYY-MM-DD'.length);

function entryOf(course: DueCourse, web: string | undefined): DayEntry[] {
  const at = soonestDueAt({
    dueAt: course.dueAt?.toISOString() ?? null,
    pathDueAt: course.pathDueAt?.toISOString(),
  });
  if (at === null) {
    return [];
  }
  const url = web && `${web}/courses/${course.id}`;
  return [
    {
      uid: `${course.id}@due-dates`,
      day: utcDay(at),
      title: `Due: ${course.title}`,
      // Not every calendar shows an entry's own link.
      ...(url && { url, description: `Open the course: ${url}` }),
    },
  ];
}

/** Someone's due dates as an .ics file. `web` is where their LMS opens. */
export const dueCalendar = (
  courses: readonly DueCourse[],
  web: string | undefined,
  at: Date,
): string =>
  calendarText({ name: NAME, entries: courses.flatMap((course) => entryOf(course, web)), at });
