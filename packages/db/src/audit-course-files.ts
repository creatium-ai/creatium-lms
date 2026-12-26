import { count as countOf } from './audit-people.js';
import { id } from './audit-roles.js';

/** What the file of a course held, on its way out or in. */
export type FileCounts = { modules: string; lessons: string };
/** With what says how it was made: as a copy of another course, or from the file of one. */
export type CourseCreated = { copiedFrom?: string } | FileCounts;

export const fileCounts = ({ modules, lessons }: FileCounts): FileCounts => ({
  modules: countOf(modules),
  lessons: countOf(lessons),
});

export const courseCreated = (given: CourseCreated): CourseCreated => {
  if ('lessons' in given) {
    return fileCounts(given);
  }
  return given.copiedFrom === undefined ? {} : { copiedFrom: id(given.copiedFrom) };
};
