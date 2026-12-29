import type { PersonCourseRow } from './person-courses';

export type CourseTab = 'todo' | 'done';
export type SplitCourses = Record<CourseTab, PersonCourseRow[]>;

/** What is left to do, the courses in progress first, and what is done; else as they came. */
export function splitCourses(courses: readonly PersonCourseRow[]): SplitCourses {
  const inState = (state: PersonCourseRow['state']) =>
    courses.filter((course) => course.state === state);
  return {
    todo: [...inState('in_progress'), ...inState('not_started')],
    done: inState('completed'),
  };
}
