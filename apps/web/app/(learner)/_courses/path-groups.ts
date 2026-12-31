import { soonestDueAt } from '@open-lms/contracts';
import type { MyCourse } from '../../_api/my-course';
import type { LearnerPath } from '../_learning/paths';
import { coursePath } from '../_ui/routes';
import { toCourseRow, type CourseRow } from './course-row';
import { completedOn } from './completed-on';

export interface PathDue {
  at: string;
  overdue: boolean;
}

/** One course of a path. `row` says how far it is; null while that part of the list is not read. */
export interface PathStep {
  id: string;
  /** Its number in the path, from 1; null while the courses before it are not known. */
  place: number | null;
  title: string;
  href: string;
  completedAt: string | null;
  row: CourseRow | null;
}

export interface PathGroup {
  id: string;
  title: string;
  isDone: boolean;
  done: number;
  total: number;
  due: PathDue | null;
  /** False when some of its courses could not be read, so `steps` lacks them. */
  isWhole: boolean;
  /** What is left, the next one first; everything once the path is done. */
  steps: PathStep[];
}

export interface Grouped {
  groups: PathGroup[];
  /** The rows no group shows. */
  singles: CourseRow[];
}

function groupOf(path: LearnerPath, rows: ReadonlyMap<string, CourseRow>): PathGroup {
  const { id, title, completedAt, completedCourses, totalCourses, dueAt, overdue } = path;
  const isDone = completedAt !== null;
  const isWhole = path.courses.length === totalCourses;
  const steps = path.courses.map((course, index) => ({
    ...course,
    completedAt: completedOn(course),
    place: isWhole ? index + 1 : null,
    href: coursePath(course.id),
    row: rows.get(course.id) ?? null,
  }));
  return {
    id,
    title,
    isDone,
    done: completedCourses,
    total: totalCourses,
    due: dueAt === null ? null : { at: dueAt, overdue },
    isWhole,
    steps: isDone ? steps : steps.filter((step) => step.completedAt === null),
  };
}

/** The courses by path, in the order to take them, and those that are in no path. */
export function groupCourses(
  items: readonly (MyCourse | null | undefined)[],
  paths: readonly LearnerPath[] | null | undefined,
): Grouped {
  const rows = new Map(
    items.flatMap((item) => (item ? [[item.course.id, toCourseRow(item)] as const] : [])),
  );
  const groups = (paths ?? []).map((path) => groupOf(path, rows));
  const shown = new Set(groups.flatMap(({ steps }) => steps.map((step) => step.id)));
  return {
    groups,
    singles: [...rows].filter(([courseId]) => !shown.has(courseId)).map(([, row]) => row),
  };
}

/** Whether a finished course is to do again: a lesson was added, or its certificate is renewed. */
const isReopened = (row: CourseRow | null): row is CourseRow =>
  row !== null && (row.added > 0 || row.state === 'in_progress');

/** Courses of finished paths with something to do again. Each once. */
export function reopenedIn(groups: readonly PathGroup[]): CourseRow[] {
  const rows = groups
    .filter(({ isDone }) => isDone)
    .flatMap(({ steps }) => steps.map(({ row }) => row).filter(isReopened));
  return [...new Set(rows)];
}

const soonest = (dues: readonly PathDue[]): PathDue | undefined =>
  dues.toSorted((one, other) => one.at.localeCompare(other.at))[0];

/** A course's own date. A finished course is never late, also when a lesson was added since. */
export const ownDue = (dueAt: string | null, isFinished: boolean): PathDue | null =>
  dueAt === null || isFinished ? null : { at: dueAt, overdue: Date.parse(dueAt) < Date.now() };

/** The same for a course read by itself, which says what its learning paths ask for too. */
export const dueOfCourse = (
  { ended, renewing, ...days }: Pick<MyCourse, 'dueAt' | 'pathDueAt' | 'ended' | 'renewing'>,
  isFinished: boolean,
): PathDue | null =>
  // Nothing can be done in a course that has closed, so nothing in it is due. One that is taken
  // again to renew a certificate was done in time.
  ended || renewing ? null : ownDue(soonestDueAt(days), isFinished);

/** When the course has to be done: its own date or that of a path that holds it, the soonest. */
export function dueOfRow(groups: readonly PathGroup[], row: CourseRow): PathDue | undefined {
  if (row.access?.ended) {
    return undefined;
  }
  return soonest(
    groups
      .filter((group) => group.steps.some((step) => step.row?.key === row.key))
      .flatMap(({ isDone, due }) => (isDone || due === null ? [] : [due]))
      .concat(ownDue(row.dueAt, row.state === 'completed' || row.added > 0) ?? []),
  );
}

/** Whether the home can be opened on it: something left to do, and a way in. */
export const canPick = ({ state, href, access }: CourseRow): boolean =>
  state !== 'completed' && href !== null && !access?.ended;
