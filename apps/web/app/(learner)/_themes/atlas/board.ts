import type { CourseCard } from '../../_home/model';

/** One row on a wide screen. The rest are on the page with all courses. */
export const MOST_CARDS = 4;

export type BoardFilter = 'all' | 'in_progress' | 'completed';

type Sorted = Pick<CourseCard, 'state' | 'added' | 'due' | 'completedAt'>;

/**
 * Late first, then what was begun, then what waits with a date. A finished one with new lessons
 * comes after those never finished, as on every home, and the finished ones last.
 */
function placeOf({ state, added, due }: Sorted): number {
  if (state === 'completed') {
    return 5;
  }
  if (added) {
    return 4;
  }
  if (due?.overdue) {
    return 0;
  }
  if (state === 'in_progress') {
    return 1;
  }
  return due === undefined ? 3 : 2;
}

const dateOf = ({ state, due, completedAt }: Sorted): string =>
  (state === 'completed' ? completedAt : due?.at) ?? '';

/** Within the late and the dated ones the soonest comes first; of the finished, the latest. */
function byDate(one: Sorted, other: Sorted): number {
  if (one.state === 'in_progress' && !one.due?.overdue) {
    return 0;
  }
  const order = dateOf(one).localeCompare(dateOf(other));
  return one.state === 'completed' ? -order : order;
}

/**
 * The courses a choice shows, in the order of the board. The one the home is open on comes before
 * all others, also before a late one, so the row starts with the course of the big card.
 */
export const boardOf = (
  courses: readonly CourseCard[],
  shown: BoardFilter,
  openId?: string,
): CourseCard[] =>
  courses
    .filter(({ state }) => shown === 'all' || state === shown)
    .sort(
      (one, other) =>
        Number(other.id === openId) - Number(one.id === openId) ||
        placeOf(one) - placeOf(other) ||
        byDate(one, other),
    );

const MINUTE = 60;
/** From here on the minutes no longer matter, and would not fit on a phone. */
const MANY_HOURS = 100;

/** A length as "6h 40m"; null when none was recorded. */
export function timeText(seconds: number): string | null {
  if (seconds <= 0) {
    return null;
  }
  const minutes = Math.floor(seconds / MINUTE);
  const hours = Math.floor(minutes / MINUTE);
  if (hours === 0) {
    return minutes === 0 ? '<1m' : `${minutes}m`;
  }
  const rest = minutes % MINUTE;
  return rest === 0 || hours >= MANY_HOURS ? `${hours}h` : `${hours}h ${rest}m`;
}
