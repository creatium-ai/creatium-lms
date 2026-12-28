import 'server-only';
import { CourseParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { deleteCourse } from '../../../../_api/courses';
import { coursePath } from '../_course/model';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { failureOf, type Failure } from './outcome';

export type DeleteResult =
  | { kind: 'deleted' }
  /** It was a draft on the page, and somebody published it since. */
  | { kind: 'published_meanwhile' }
  | Failure;

/** Deletes a course for good. A `conflict` means that people are, or were, enrolled in it. */
export async function removeCourse(id: unknown, wasPublished: unknown): Promise<DeleteResult> {
  const params = CourseParams.safeParse({ courseId: id });
  if (!params.success || typeof wasPublished !== 'boolean') {
    return { kind: 'failed', requestId: null };
  }
  const { courseId } = params.data;
  const answer = await deleteCourse(courseId, wasPublished);
  if (!answer.ok && answer.kind === 'conflict' && answer.paths?.includes('wasPublished')) {
    revalidatePath(coursePath(courseId));
    return { kind: 'published_meanwhile' };
  }
  if (!answer.ok) {
    return failureOf(answer);
  }
  revalidatePath(COURSES_PATH);
  revalidatePath(OWN_PATH);
  return { kind: 'deleted' };
}
