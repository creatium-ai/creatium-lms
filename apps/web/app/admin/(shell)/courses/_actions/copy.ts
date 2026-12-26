import 'server-only';
import { CourseParams, CoverPhoto } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { Course } from '../../../../_api/course-shape';
import { copyCourse, updateCourse } from '../../../../_api/courses';
import { loadedPictureOf } from '../_cover/picture';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { failureOf, type Failure } from './outcome';

export type CopyResult =
  | { kind: 'copied'; id: string }
  /** The company may store no more, or is being moved to another LMS: said by the API. */
  | { kind: 'no_room'; why: string }
  | Failure;

/**
 * A course without a picture shows one that goes with its name, and the copy has another name. It
 * is given the one the first course shows. Without it the copy is still complete.
 */
async function keepPhoto(copy: Course, shown: CoverPhoto | undefined): Promise<void> {
  if (shown && !copy.coverPhoto && loadedPictureOf(copy) === null) {
    await updateCourse(copy.id, { coverPhoto: shown });
  }
}

/** Makes a draft with all that is in the course, and nothing of its learners. */
export async function makeCopy(id: unknown, shownPhoto: unknown): Promise<CopyResult> {
  const params = CourseParams.safeParse({ courseId: id });
  const shown = CoverPhoto.optional().safeParse(shownPhoto);
  if (!params.success || !shown.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await copyCourse(params.data.courseId);
  if (!answer.ok) {
    return answer.kind === 'conflict' && answer.companyLimit
      ? { kind: 'no_room', why: answer.companyLimit.message }
      : failureOf(answer);
  }
  await keepPhoto(answer.data, shown.data);
  revalidatePath(COURSES_PATH);
  revalidatePath(OWN_PATH);
  return { kind: 'copied', id: answer.data.id };
}
