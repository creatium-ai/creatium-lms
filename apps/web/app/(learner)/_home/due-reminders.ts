import { SUMMARY_DUE_SOON_DAYS } from '@open-lms/contracts';
import { longDay } from '../_learning/model';
import { coursePath } from '../_ui/routes';
import type { CourseCard, HomeCourse } from './model';

const DAY = 86_400_000;
const SHOWN = 3;

/** Like a course's due date, today is a UTC calendar day, even across a change of clocks. */
export const utcDay = (time: number) => Math.floor(time / DAY);
export const nextMidnight = (time: number) => (utcDay(time) + 1) * DAY - time;

export interface Reminder {
  id: string;
  title: string;
  cover: string;
  action: 'Start' | 'Continue';
  href: string;
  due: string;
  endsAt?: string;
}

function pending(
  course: CourseCard,
): course is CourseCard & { due: NonNullable<CourseCard['due']> } {
  return (
    !!course.due &&
    Number.isFinite(Date.parse(course.due.at)) &&
    course.closed === undefined &&
    course.state !== 'completed'
  );
}

/** Only three distinct later courses can affect the three reminders shown. */
export function earliestDue(cards: readonly CourseCard[]): CourseCard[] {
  const unique = new Map<string, CourseCard>();
  for (const card of cards
    .filter(pending)
    .sort((a, b) => Date.parse(a.due.at) - Date.parse(b.due.at))) {
    if (!unique.has(card.id)) {
      unique.set(card.id, card);
    }
    if (unique.size === SHOWN) {
      break;
    }
  }
  return [...unique.values()];
}

export function dueCourses(courses: readonly CourseCard[], active: HomeCourse | null): Reminder[] {
  return courses.flatMap((course): Reminder[] => {
    if (!pending(course)) {
      return [];
    }
    const { id, title, cover, state, due } = course;
    return [
      {
        id,
        title,
        cover,
        due: due.at,
        endsAt: course.endsAt,
        action: state === 'not_started' ? 'Start' : 'Continue',
        href: active?.id === id ? active.href : coursePath(id),
      },
    ];
  });
}

function when(days: number, late: boolean) {
  if (days < 0) {
    return `${-days} ${days === -1 ? 'day' : 'days'} late, was due`;
  }
  if (days === 0) {
    return late ? 'Overdue today,' : 'Due today,';
  }
  return days === 1 ? 'Due tomorrow,' : `Due in ${days} days,`;
}

const endOf = ({ endsAt }: Reminder) => (endsAt ? Date.parse(endsAt) : Infinity);

export const accessEnded = (course: Reminder, now: number) => endOf(course) <= now;

/** The first three by deadline. A course inherited through several paths appears once. */
export function remindersFor(courses: readonly Reminder[], now: number) {
  const today = utcDay(now);
  const seen = new Set<string>();
  return courses
    .filter((course) => !accessEnded(course, now))
    .map((course) => {
      const time = Date.parse(course.due);
      return { ...course, time, days: utcDay(time) - today, late: time < now };
    })
    .filter(({ days }) => days <= SUMMARY_DUE_SOON_DAYS)
    .sort((a, b) => a.time - b.time)
    .filter(({ id }) => {
      if (seen.has(id)) {
        return false;
      }
      seen.add(id);
      return true;
    })
    .slice(0, SHOWN)
    .map((course) => ({
      ...course,
      description: `${when(course.days, course.late)} ${longDay(course.due)}`,
    }));
}

/** Access closes at the end instant. A course becomes overdue just after its deadline. */
export function nextChange(courses: readonly Reminder[], now: number) {
  let wait = nextMidnight(now);
  for (const course of courses) {
    const end = endOf(course);
    if (end <= now) {
      continue;
    }
    if (Number.isFinite(end)) {
      wait = Math.min(wait, end - now);
    }
    const at = Date.parse(course.due);
    if (at >= now) {
      wait = Math.min(wait, at - now + 1);
    }
  }
  return wait;
}
