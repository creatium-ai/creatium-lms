'use server';

import { CourseParams, JoinByCode } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { enrollInCourse, joinCourseByCode } from '../../../_api/course-catalog';
import { readMyCourse } from '../../../_api/learning';
import { toCourseRow } from '../../_courses/course-row';
import type { CodeAnswer } from '../../_courses/join-code';
import type { EnrollAnswer } from '../../_courses/offers';
import { stateOfFailure } from '../../_guard/decide';
import { MY_COURSES_PATH } from '../../_ui/routes';

/** Another try can work after these. What is wrong with an account stays until it is put right. */
const MAY_PASS: ReadonlySet<string> = new Set(['error', 'unreachable', 'auth_unavailable']);

/** Draws no new page: the course keeps its place in the list. */
export async function enroll(courseId: string): Promise<EnrollAnswer> {
  const parsed = CourseParams.safeParse({ courseId });
  if (!parsed.success) {
    return 'unavailable';
  }
  const result = await enrollInCourse(parsed.data.courseId);
  if (result.ok && result.data.status === 'already_enrolled') {
    const mine = await readMyCourse(parsed.data.courseId).catch(() => null);
    return mine?.ok ? toCourseRow(mine.data) : 'failed';
  }
  if (result.ok) {
    return 'enrolled';
  }
  if (result.failure.code === 'not_found') {
    return 'unavailable';
  }
  return MAY_PASS.has(stateOfFailure(result.failure).kind) ? 'failed' : 'refused';
}

/** Opens the course next, so the list is read again for whoever comes back to it. */
export async function joinWithCode(code: string, courseId?: string): Promise<CodeAnswer> {
  const parsed = JoinByCode.safeParse({ code, courseId });
  if (!parsed.success) {
    return 'wrong';
  }
  const result = await joinCourseByCode(parsed.data);
  if (result.ok) {
    revalidatePath(MY_COURSES_PATH);
    return { courseId: result.data.courseId };
  }
  const { failure } = result;
  if (failure.code === 'not_found') {
    return 'wrong';
  }
  if (failure.code === 'too_many_requests') {
    return 'too_many';
  }
  return MAY_PASS.has(stateOfFailure(failure).kind) ? 'failed' : 'refused';
}
