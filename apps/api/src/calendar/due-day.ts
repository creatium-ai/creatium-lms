import { soonestDueAt } from '@open-lms/contracts';
import { type DueCourse } from '@open-lms/db';

/** The day a course is due, `2027-01-12`. It is written in UTC, as on the page of the course. */
export function dueDayOf({ dueAt, pathDueAt }: DueCourse): string | null {
  const at = soonestDueAt({
    dueAt: dueAt?.toISOString() ?? null,
    pathDueAt: pathDueAt?.toISOString(),
  });
  return at && at.slice(0, 'YYYY-MM-DD'.length);
}
