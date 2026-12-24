import 'server-only';
import { CourseParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { deleteCourse } from '../../../../_api/courses';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { failureOf, type Failure } from './outcome';

export type DeleteResult = { kind: 'deleted' } | Failure;

/** Deletes a course for good. A `conflict` means that people are, or were, enrolled in it. */
export async function removeCourse(id: unknown): Promise<DeleteResult> {
  const params = CourseParams.safeParse({ courseId: id });
  if (!params.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await deleteCourse(params.data.courseId);
  if (!answer.ok) {
    return failureOf(answer);
  }
  revalidatePath(COURSES_PATH);
  revalidatePath(OWN_PATH);
  return { kind: 'deleted' };
}
