// `PUT /me/active-course`: the course a person picks as the active one, by the real API's rules.
import { ActiveCourseBody } from '@open-lms/contracts';
import { isOpen } from './choice.ts';
import { NOT_FOUND, NOT_VALID, ok, refuse, type Answer } from './learning.ts';
import type { Session } from './sessions.ts';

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
