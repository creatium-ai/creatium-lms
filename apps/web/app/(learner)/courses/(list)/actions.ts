'use server';

import { CourseParams } from '@open-lms/contracts';
import { enrollInCourse, takeBackRequest } from '../../../_api/course-catalog';
import { readMyCourse } from '../../../_api/learning';
import { toCourseRow } from '../../_courses/course-row';
import type { EnrollAnswer } from '../../_courses/offers';
import { stateOfFailure } from '../../_guard/decide';

/** Another try can work after these. What is wrong with an account stays until it is put right. */
const MAY_PASS: ReadonlySet<string> = new Set(['error', 'unreachable', 'auth_unavailable']);

type Asked = Awaited<ReturnType<typeof enrollInCourse | typeof takeBackRequest>>;

async function answerOf(asked: Asked, courseId: string): Promise<EnrollAnswer> {
  if (!asked.ok) {
    if (asked.failure.code === 'not_found') {
      return 'unavailable';
    }
    return MAY_PASS.has(stateOfFailure(asked.failure).kind) ? 'failed' : 'refused';
  }
  const { data } = asked;
  switch (data.status) {
    case 'already_enrolled': {
      const mine = await readMyCourse(courseId).catch(() => null);
      return mine?.ok ? toCourseRow(mine.data) : 'failed';
    }
    case 'joined':
      return 'enrolled';
    case 'taken_back':
      return data.join ?? 'open';
    default:
      return data.status;
  }
}

/**
 * Joins the course, asks for it or waits for a place, whichever it is now. `leaving` takes that back.
 * Draws no new page: the course keeps its place in the list.
 */
export async function enroll(id: string, leaving = false): Promise<EnrollAnswer> {
  const parsed = CourseParams.safeParse({ courseId: id });
  if (!parsed.success) {
    return 'unavailable';
  }
  const { courseId } = parsed.data;
  return answerOf(await (leaving ? takeBackRequest : enrollInCourse)(courseId), courseId);
}
