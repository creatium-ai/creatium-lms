'use server';

import { CourseParams, JoinByCode } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { enrollInCourse, joinCourseByCode, takeBackRequest } from '../../../_api/course-catalog';
import { readMyCourse } from '../../../_api/learning';
import { toCourseRow } from '../../_courses/course-row';
import type { CodeAnswer } from '../../_courses/join-code';
import type { EnrollAnswer } from '../../_courses/offers';
import { stateOfFailure } from '../../_guard/decide';
import { MY_COURSES_PATH } from '../../_ui/routes';

/** Another try can work after these. What is wrong with an account stays until it is put right. */
const MAY_PASS: ReadonlySet<string> = new Set(['error', 'unreachable', 'auth_unavailable']);

type Asked = Awaited<ReturnType<typeof enrollInCourse | typeof takeBackRequest>>;

function afterFailure(failure: Parameters<typeof stateOfFailure>[0]): 'failed' | 'refused' {
  return MAY_PASS.has(stateOfFailure(failure).kind) ? 'failed' : 'refused';
}

async function answerOf(asked: Asked, courseId: string): Promise<EnrollAnswer> {
  if (!asked.ok) {
    return asked.failure.code === 'not_found' ? 'unavailable' : afterFailure(asked.failure);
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
      return data.needsCode ? 'code' : (data.join ?? 'open');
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

/** Opens the course next, so the list is read again for whoever comes back to it. */
export async function joinWithCode(code: string, courseId?: string): Promise<CodeAnswer> {
  const parsed = JoinByCode.safeParse({ code, courseId });
  if (!parsed.success) {
    return 'wrong';
  }
  const result = await joinCourseByCode(parsed.data);
  if (result.ok) {
    const { status, courseId: opened } = result.data;
    if (status === 'requested' || status === 'waitlisted') {
      return status;
    }
    revalidatePath(MY_COURSES_PATH);
    return { courseId: opened };
  }
  const { failure } = result;
  if (failure.code === 'not_found') {
    return 'wrong';
  }
  if (failure.code === 'too_many_requests') {
    return 'too_many';
  }
  return afterFailure(failure);
}
