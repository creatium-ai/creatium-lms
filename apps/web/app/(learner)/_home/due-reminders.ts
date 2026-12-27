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
}

export function dueCourses(courses: readonly CourseCard[], active: HomeCourse | null): Reminder[] {
  return courses.flatMap((course): Reminder[] => {
    if (!course.due || course.closed !== undefined || course.state === 'completed') {
      return [];
    }
    const { id, title, cover, state, due } = course;
    return [
      {
        id,
        title,
        cover,
        due: due.at,
        action: state === 'not_started' ? 'Start' : 'Continue',
        href: active?.id === id ? active.href : coursePath(id),
      },
    ];
  });
}

function when(days: number) {
  if (days < 0) {
    return `${-days} ${days === -1 ? 'day' : 'days'} late, was due`;
  }
  if (days === 0) {
    return 'Due today,';
  }
  return days === 1 ? 'Due tomorrow,' : `Due in ${days} days,`;
}

/** The first three by deadline. A course inherited through several paths appears once. */
export function remindersFor(courses: readonly Reminder[], today: number) {
  const seen = new Set<string>();
  return courses
    .map((course) => ({ ...course, days: utcDay(Date.parse(course.due)) - today }))
    .filter(({ days }) => days <= SUMMARY_DUE_SOON_DAYS)
    .sort((a, b) => a.days - b.days)
    .filter(({ id }) => {
      if (seen.has(id)) {
        return false;
      }
      seen.add(id);
      return true;
    })
    .slice(0, SHOWN)
    .map((course) => ({ ...course, description: `${when(course.days)} ${longDay(course.due)}` }));
}
