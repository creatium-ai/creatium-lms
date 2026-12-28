import { soonestDueAt } from '@open-lms/contracts';
import type { MyCourse } from '../../_api/my-course';
import { toCourseRow, type CourseRow } from '../_courses/course-row';
import { dueOfRow, type PathGroup } from '../_courses/path-groups';
import { homeCoursePath } from '../_ui/routes';
import type { CourseCard } from './model';

// Home asks for the earliest path date with each page, including courses beyond the picker.
const homeRow = (item: MyCourse): CourseRow => toCourseRow({ ...item, dueAt: soonestDueAt(item) });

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

/** Courses without a date come after any date. */
function waitsUntil(row: CourseRow, groups: readonly PathGroup[]): number {
  const due = row.state === 'not_started' ? dueOfRow(groups, row) : undefined;
  return due === undefined ? Number.MAX_SAFE_INTEGER : Date.parse(due.at);
}

/** The course the cards start with. `bySoonest`: of those not started, the one due first. */
export function firstOf(
  courses: readonly MyCourse[],
  bySoonest = false,
  groups: readonly PathGroup[] = [],
): MyCourse | undefined {
  return courses
    .filter(({ available }) => available)
    .map((course) => ({ course, row: homeRow(course) }))
    .sort(
      ({ row: a }, { row: b }) =>
        placeOf(a) - placeOf(b) || (bySoonest ? waitsUntil(a, groups) - waitsUntil(b, groups) : 0),
    )[0]?.course;
}

/** Also true when they have no cards, because each was taken offline once it was finished. */
export const isAllFinished = (courses: readonly MyCourse[]): boolean =>
  courses.length > 0 && courses.every((course) => toCourseRow(course).state === 'completed');

function closedAccess(row: CourseRow): CourseCard['closed'] {
  if (row.href === null) {
    return null;
  }
  return row.access?.ended ? row.access : undefined;
}

/** The person's courses as cards: the started ones first, the finished ones last. */
export function courseCards(
  courses: readonly MyCourse[],
  groups: readonly PathGroup[] = [],
): CourseCard[] {
  return courses
    .filter((course) => course.available || course.countedAs === 'completed')
    .map((course) => ({ row: homeRow(course), id: course.course.id }))
    .sort((a, b) => placeOf(a.row) - placeOf(b.row))
    .map(({ row, id }) => ({
      id,
      title: row.title,
      cover: row.cover,
      state: row.state,
      percent: shownPercent(row),
      added: row.added,
      href: homeCoursePath(id),
      due: dueOfRow(groups, row),
      completedAt: row.state === 'completed' ? (row.completedAt ?? undefined) : undefined,
      closed: closedAccess(row),
    }));
}
