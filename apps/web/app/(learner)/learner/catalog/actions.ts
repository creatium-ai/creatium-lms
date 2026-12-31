'use server';

import { CourseParams } from '@open-lms/contracts';
import { enrollInCourse } from '../../../_api/course-catalog';
import { PATHS } from '../../_course/refused';
import { stateOfFailure } from '../../_guard/decide';

/** Another try can work after these. What is wrong with an account stays until it is put right. */
const MAY_PASS: ReadonlySet<string> = new Set(['error', 'unreachable', 'auth_unavailable']);

export async function enroll(courseId: string) {
  const parsed = CourseParams.safeParse({ courseId });
  if (!parsed.success) {
    return 'unavailable' as const;
  }
  const result = await enrollInCourse(parsed.data.courseId);
  if (result.ok) {
    // A page refresh would remove the card and its Open course link.
    return result.data.status;
  }
  if (result.failure.code === 'not_found') {
    return 'unavailable' as const;
  }
  const { kind, limit } = stateOfFailure(result.failure);
  if (!MAY_PASS.has(kind)) {
    return { kind, limit, ...PATHS };
  }
  throw new Error('Could not enroll.');
}
