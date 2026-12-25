// The course a person picked as the active one: `PUT /me/active-course`, by the real API's rules.
import { ActiveCourseBody } from '@open-lms/contracts';
import { itemsOf, type MockEnrolment } from './courses.ts';
import { NOT_FOUND, NOT_VALID, ok, refuse, type Answer } from './learning.ts';
import type { Session } from './sessions.ts';

export interface MockChoice {
  courseId: string | null;
  /** False for an API from before it kept the choice. */
  isKept: boolean;
  /** How many of the next saves fail with a server error. */
  fail: number;
}

export const newChoice = (): MockChoice => ({ courseId: null, isKept: true, fail: 0 });

const isOpen = ({ removed, course }: MockEnrolment): boolean => !removed && course.published;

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

export function pickCourse({ choice, enrolments }: Session, input: unknown): Answer {
  if (choice.fail > 0) {
    choice.fail -= 1;
    return refuse(500, 'internal');
  }
  const body = ActiveCourseBody.safeParse(input);
  if (!body.success) {
    return NOT_VALID;
  }
  const { courseId } = body.data;
  const isMine = enrolments.some((one) => one.course.id === courseId && isOpen(one));
  if (!choice.isKept || !isMine) {
    return NOT_FOUND;
  }
  choice.courseId = courseId;
  return ok({ courseId });
}
