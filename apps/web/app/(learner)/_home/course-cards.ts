import type { MyCourse } from '../../_api/my-course';
import { toCourseRow, type CourseRow } from '../_courses/course-row';
import { dueOfRow } from '../_courses/path-groups';
import { homeCoursePath } from '../_ui/routes';
import type { CourseCard } from './model';

const FIRST: Readonly<Record<CourseRow['state'], number>> = {
  in_progress: 0,
  not_started: 1,
  completed: 2,
};
const ALL_DONE = 100;

export function shownPercent({ state, percent }: CourseRow): number | null {
  if (state === 'not_started') {
    return null;
  }
  return state === 'completed' ? ALL_DONE : (percent ?? 0);
}

/** The course the cards start with. */
export const firstOf = (courses: readonly MyCourse[]): MyCourse | undefined =>
  courses.filter(({ available }) => available).sort((a, b) => FIRST[a.state] - FIRST[b.state])[0];

/** Also true when they have no cards, because each was taken offline once it was finished. */
export const isAllFinished = (courses: readonly MyCourse[]): boolean =>
  courses.length > 0 && courses.every(({ state }) => state === 'completed');

/** The person's courses as cards: the started ones first, the finished ones last. */
export function courseCards(courses: readonly MyCourse[]): CourseCard[] {
  return courses
    .filter(({ available }) => available)
    .map((course) => ({ row: toCourseRow(course), id: course.course.id }))
    .sort((a, b) => FIRST[a.row.state] - FIRST[b.row.state])
    .map(({ row, id }) => ({
      id,
      title: row.title,
      cover: row.cover,
      state: row.state,
      percent: shownPercent(row),
      href: homeCoursePath(id),
      due: dueOfRow([], row),
      completedAt: row.completedAt ?? undefined,
    }));
}
