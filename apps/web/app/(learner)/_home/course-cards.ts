import type { MyCourse } from '../../_api/my-course';
import { toCourseRow, type CourseRow } from '../_courses/course-row';
import { dueOfRow } from '../_courses/path-groups';
import { homeCoursePath } from '../_ui/routes';
import type { CourseCard } from './model';

const FIRST: Readonly<Record<CourseRow['state'], number>> = {
  in_progress: 0,
  not_started: 1,
  completed: 3,
};
/** After what was never finished, before what has nothing to do in it. */
const REOPENED = 2;
const ALL_DONE = 100;

export function shownPercent({ state, percent }: CourseRow): number | null {
  if (state === 'not_started') {
    return null;
  }
  return state === 'completed' ? ALL_DONE : (percent ?? 0);
}

const placeOf = ({ state, added }: CourseRow): number => (added > 0 ? REOPENED : FIRST[state]);

/** The course the cards start with. */
export const firstOf = (courses: readonly MyCourse[]): MyCourse | undefined =>
  courses
    .filter(({ available }) => available)
    .sort((a, b) => placeOf(toCourseRow(a)) - placeOf(toCourseRow(b)))[0];

/** Also true when they have no cards, because each was taken offline once it was finished. */
export const isAllFinished = (courses: readonly MyCourse[]): boolean =>
  courses.length > 0 && courses.every((course) => toCourseRow(course).state === 'completed');

/** The person's courses as cards: the started ones first, the finished ones last. */
export function courseCards(courses: readonly MyCourse[]): CourseCard[] {
  return courses
    .filter(({ available }) => available)
    .map((course) => ({ row: toCourseRow(course), id: course.course.id }))
    .sort((a, b) => placeOf(a.row) - placeOf(b.row))
    .map(({ row, id }) => ({
      id,
      title: row.title,
      cover: row.cover,
      state: row.state,
      percent: shownPercent(row),
      added: row.added,
      href: homeCoursePath(id),
      due: dueOfRow([], row),
      completedAt: row.state === 'completed' ? (row.completedAt ?? undefined) : undefined,
    }));
}
