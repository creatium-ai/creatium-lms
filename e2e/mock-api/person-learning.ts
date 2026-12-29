// How one person is doing, as `GET /people/{id}` says it. The course routes keep the enrollments
// and import the people routes, so they hand over how to read them.
import type { PersonCourse, PersonLearning } from '@open-lms/contracts';

type Read = (token: string, personId: string) => PersonLearning | null;

let read: Read = () => null;
export const readLearningWith = (reader: Read): void => {
  read = reader;
};
/** Null where the caller may not see it. */
export const learningNow: Read = (token, personId) => read(token, personId);

/** Counted from the published courses the person has now, by the rules of the real API. */
export function learningIn(courses: readonly PersonCourse[]): PersonLearning {
  const given = courses.filter(({ course, removedAt }) => course.published && removedAt === null);
  const open = given.filter(({ completedAt }) => completedAt === null);
  const days = given.flatMap(({ attempt }) => (attempt ? [attempt.lastActivityAt] : []));
  return {
    given: given.length,
    done: given.length - open.length,
    inProgress: open.filter(({ attempt }) => attempt !== null).length,
    lastActiveAt: days.sort().at(-1) ?? null,
  };
}
