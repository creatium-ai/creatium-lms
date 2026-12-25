// The course a person picked as the active one, and what the list of their courses says of it.
import { itemsOf, type MockEnrolment } from './courses.ts';
import type { Session } from './sessions.ts';

export interface MockChoice {
  courseId: string | null;
  /** False for an API from before it kept the choice. */
  isKept: boolean;
  /** How many of the next saves fail with a server error. */
  fail: number;
}

export const newChoice = (): MockChoice => ({ courseId: null, isKept: true, fail: 0 });

export const isOpen = ({ removed, course }: MockEnrolment): boolean => !removed && course.published;

const isToDo = (enrolment: MockEnrolment): boolean =>
  [enrolment, ...itemsOf(enrolment)].some(({ completedAt }) => completedAt === null);

/** What the first page of the list says of it. An older API says nothing. */
export function shownChoice({ choice, enrolments }: Session): { activeCourseId?: string | null } {
  if (!choice.isKept) {
    return {};
  }
  const found = enrolments.find(({ course }) => course.id === choice.courseId);
  return { activeCourseId: found && isOpen(found) && isToDo(found) ? found.course.id : null };
}
