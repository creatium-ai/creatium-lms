'use server';

import { CourseParams } from '@open-lms/contracts';
import { enrollInCourse } from '../../../_api/course-catalog';
import { readMyCourse } from '../../../_api/learning';
import { toCourseRow } from '../../_courses/course-row';
import type { EnrollAnswer } from '../../_courses/offers';
import { stateOfFailure } from '../../_guard/decide';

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
    return mine?.ok ? toCourseRow(mine.data) : 'enrolled';
  }
  if (result.ok) {
    return 'enrolled';
  }
  if (result.failure.code === 'not_found') {
    return 'unavailable';
  }
  return MAY_PASS.has(stateOfFailure(result.failure).kind) ? 'failed' : 'refused';
}
