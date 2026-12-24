// What the people of a manager's units learn in the mock organisation.
import { confirmed, COURSES, enrolled, watched, type Enrolled } from './courses-data.ts';
import { peopleOfUnits } from './people.ts';

const DAY_MS = 86_400_000;
const LEARNERS = 8;

const idOf = (prefix: string, index: number): string =>
  `${prefix}-4444-4444-8444-${String(index).padStart(12, '0')}`;

/** Enrolled that many days ago and, where they have learned since, nine days later. */
function dated(row: Enrolled, daysAgo: number): Enrolled {
  const at = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();
  const learned = at(daysAgo - 9.5);
  const { attempt } = row;
  return {
    ...row,
    enrolledAt: at(daysAgo - 0.5),
    completedAt: row.completedAt && learned,
    attempt: attempt && {
      ...attempt,
      startedAt: learned,
      lastActivityAt: learned,
      completedAt: attempt.completedAt && learned,
    },
  };
}

/** Twelve enrollments, nine of them completed. None for a caller who manages no unit. */
export function teamClasses(token: string): Enrolled[] {
  return (peopleOfUnits(token) ?? []).slice(0, LEARNERS).flatMap((person, index) => {
    const row = (courseId: string, prefix: string) =>
      enrolled(courseId, person, idOf(prefix, index));
    const first = row(COURSES.crowded, '44444447');
    const second = row(COURSES.watched, '44444448');
    return [
      dated(index < 6 ? confirmed(first) : first, 40 - 4 * index),
      ...(index < 3 ? [dated(confirmed(second), 26 - 4 * index)] : []),
      ...(index === 3 ? [dated(watched(second, 0.5), 14)] : []),
    ];
  });
}
