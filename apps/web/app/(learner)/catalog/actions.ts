'use server';

import { CourseParams } from '@open-lms/contracts';
import { enrollInCourse } from '../../_api/course-catalog';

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
  throw new Error('Could not enroll.');
}
