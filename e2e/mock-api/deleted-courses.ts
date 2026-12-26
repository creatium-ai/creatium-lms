// The deleted courses of the mock API: kept for 30 days, and nothing else finds them.
import { DELETED_COURSE_DAYS, type Course, type RestorableCourse } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { daysFromNow } from './course-due.ts';

export interface DeletedOne {
  course: Course;
  deletedAt: string;
  /** How many enrolment rules went with it, and in how many learning paths it was. */
  rules: number;
  paths: number;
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

const daysAfter = (iso: string, days: number): string =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString();

export const listDeleted = (
  deleted: readonly DeletedOne[],
  search: string | null,
): RestorableCourse[] =>
  deleted
    .filter(({ course }) => course.title.toLowerCase().includes(search?.toLowerCase() ?? ''))
    .sort((one, other) => other.deletedAt.localeCompare(one.deletedAt))
    .map(({ course: { id, title, category, moduleCounts }, deletedAt }) => ({
      id,
      title,
      category,
      moduleCounts,
      deletedAt,
      deletedBy: SOMEONE,
      keptUntil: daysAfter(deletedAt, DELETED_COURSE_DAYS),
    }));

function take(state: Courses, id: string | undefined): DeletedOne | undefined {
  const one = state.deleted.find(({ course }) => course.id === id);
  state.deleted = state.deleted.filter((other) => other !== one);
  return one;
}

export function restoreDeleted(state: Courses, id: string | undefined): Answer {
  const one = take(state, id);
  if (!one) {
    return failure('not_found');
  }
  state.courses.push(one.course);
  const lost = { enrolmentRules: one.rules, learningPaths: one.paths };
  return { status: 200, body: { course: one.course, lost } };
}

export const dropDeleted = (state: Courses, id: string | undefined): Answer =>
  take(state, id) ? { status: 200, body: { id } } : failure('not_found');

/** What a test makes of a deleted course. Null: it is gone for good. */
export interface DeletedChange {
  daysAgo: number | null;
  /** In how many learning paths it was. */
  paths?: number;
}

export const withDeleted = (
  deleted: readonly DeletedOne[],
  id: string,
  { daysAgo, paths = 0 }: DeletedChange,
): DeletedOne[] =>
  deleted.flatMap((one) => {
    if (one.course.id !== id) {
      return [one];
    }
    return daysAgo === null ? [] : [{ ...one, deletedAt: daysFromNow(-daysAgo), paths }];
  });
