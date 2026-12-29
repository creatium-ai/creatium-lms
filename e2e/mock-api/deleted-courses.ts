// The deleted courses of the mock API: kept for 30 days, and nothing else finds them.
import {
  DELETED_COURSE_DAYS,
  type Course,
  type RestorableCourse,
  type RestoredCourse,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { daysFromNow } from './course-due.ts';

export interface DeletedOne {
  course: Course;
  deletedAt: string;
  /** How many enrolment rules went with it, and in how many learning paths it was. */
  rules: number;
  paths: number;
  /** Lessons of it opened a tool that was removed since. */
  lessonsWithoutTool?: RestoredCourse['lessonsWithoutTool'];
}
interface Courses {
  courses: Course[];
  deleted: DeletedOne[];
}

/** Whoever is signed in, for the list. */
const SOMEONE = 'Mara Voss';

export const deletedOf = (course: Course, rules: number): DeletedOne => ({
  course: { ...course, published: false },
  deletedAt: new Date().toISOString(),
  rules,
  paths: 0,
});

/** The API says it to the microsecond, which a Date does not have. */
const deletionOf = ({ deletedAt }: DeletedOne): string => deletedAt.replace(/Z$/, '000Z');

const daysAfter = (iso: string, days: number): string =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString();

export const listDeleted = (
  deleted: readonly DeletedOne[],
  search: string | null,
): RestorableCourse[] =>
  deleted
    .filter(({ course }) => course.title.toLowerCase().includes(search?.toLowerCase() ?? ''))
    .sort((one, other) => other.deletedAt.localeCompare(one.deletedAt))
    .map((one) => {
      const { id, title, category, moduleCounts } = one.course;
      const { deletedAt } = one;
      return {
        ...{ id, title, category, moduleCounts, deletedAt },
        deletion: deletionOf(one),
        deletedBy: SOMEONE,
        keptUntil: daysAfter(deletedAt, DELETED_COURSE_DAYS),
      };
    });

function take(state: Courses, id: string | undefined): DeletedOne | undefined {
  const one = state.deleted.find(({ course }) => course.id === id);
  state.deleted = state.deleted.filter((other) => other !== one);
  return one;
}

/** Only the deletion that was seen: one that was restored and deleted again since has another. */
function newerThan(state: Courses, id: string | undefined, seen: string | null): Answer | null {
  const one = state.deleted.find(({ course }) => course.id === id);
  return one && deletionOf(one) !== seen
    ? failure('conflict', [{ path: 'query.deletion', message: 'not its latest deletion' }])
    : null;
}

/** Without a deletion it comes back as it was deleted last. */
export function restoreDeleted(
  state: Courses,
  id: string | undefined,
  seen: string | null,
): Answer {
  const refused = seen === null ? null : newerThan(state, id, seen);
  if (refused) {
    return refused;
  }
  const one = take(state, id);
  if (!one) {
    return failure('not_found');
  }
  state.courses.push(one.course);
  const lost = { enrolmentRules: one.rules, learningPaths: one.paths };
  const { course, lessonsWithoutTool } = one;
  return { status: 200, body: { course, lost, lessonsWithoutTool } };
}

export function dropDeleted(state: Courses, id: string | undefined, seen: string | null): Answer {
  const refused = newerThan(state, id, seen);
  if (refused) {
    return refused;
  }
  return take(state, id) ? { status: 200, body: { id } } : failure('not_found');
}

/** What a test makes of a deleted course. Null: it is gone for good. */
export interface DeletedChange {
  daysAgo: number | null;
  /** In how many learning paths it was. */
  paths?: number;
  /** What it is called since someone restored it, changed it and deleted it again. */
  title?: string;
  lessonsWithoutTool?: DeletedOne['lessonsWithoutTool'];
}

export const withDeleted = (
  deleted: readonly DeletedOne[],
  id: string,
  { daysAgo, paths = 0, title, lessonsWithoutTool }: DeletedChange,
): DeletedOne[] =>
  deleted.flatMap((one) => {
    if (one.course.id !== id) {
      return [one];
    }
    const course = { ...one.course, title: title ?? one.course.title };
    const changed = { ...one, course, paths, lessonsWithoutTool };
    return daysAgo === null ? [] : [{ ...changed, deletedAt: daysFromNow(-daysAgo) }];
  });
