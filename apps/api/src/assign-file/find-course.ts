import { sameText, type CourseName } from '@open-lms/db';

/** The course a cell names, or why it cannot be told. */
export type FindCourse = (typed: string) => CourseName | 'unknown_course' | 'ambiguous_course';

const ID = '[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12}';
const ONLY_ID = new RegExp(`^${ID}$`, 'i');
/** The address of a course's page, for admins or for learners. */
const PAGE = new RegExp(`/courses/(${ID})(?:/|$)`, 'i');
const WEB = /^https?:$/;

/** The id in the path of an address. What comes after the path can name another page. */
function idInAddress(typed: string): string | undefined {
  const address = URL.parse(typed);
  return address && WEB.test(address.protocol) ? PAGE.exec(address.pathname)?.[1] : undefined;
}

const idIn = (typed: string): string | undefined =>
  (ONLY_ID.exec(typed)?.[0] ?? idInAddress(typed))?.toLowerCase();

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
