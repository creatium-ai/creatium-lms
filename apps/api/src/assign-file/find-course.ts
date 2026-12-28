import { sameText, type CourseName } from '@open-lms/db';

/** The course a cell names, or why it cannot be told. */
export type FindCourse = (typed: string) => CourseName | 'unknown_course' | 'ambiguous_course';

const ID = '[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12}';
const ONLY_ID = new RegExp(`^${ID}$`, 'i');
/** The address of a course's page, for admins or for learners. */
const PAGE = new RegExp(`^https?://.*/courses/(${ID})(?:[/?#]|$)`, 'i');

const idIn = (typed: string): string | undefined =>
  (ONLY_ID.exec(typed)?.[0] ?? PAGE.exec(typed)?.[1])?.toLowerCase();

/** Finds courses by title, whatever the letter case, and by their id or the address of their page. */
export function courseFinder(courses: readonly CourseName[]): FindCourse {
  const byId = new Map(courses.map((course) => [course.id, course]));
  const byTitle = new Map<string, CourseName | 'ambiguous_course'>();
  for (const course of courses) {
    const title = sameText(course.title);
    byTitle.set(title, byTitle.has(title) ? 'ambiguous_course' : course);
  }
  return (typed) => byTitle.get(sameText(typed)) ?? byId.get(idIn(typed) ?? '') ?? 'unknown_course';
}
