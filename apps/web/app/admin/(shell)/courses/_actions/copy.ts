import 'server-only';
import { CopyCourseBody, CourseParams, CoverPhoto } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure } from '../../../../_api/admin-call';
import type { Course } from '../../../../_api/course-shape';
import { copyCourse, updateCourse } from '../../../../_api/courses';
import { loadedPictureOf } from '../_cover/picture';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { failureOf, type Failure } from './outcome';

export type CopyResult =
  | { kind: 'copied'; id: string }
  /** The company may store no more, or is being moved to another LMS: said by the API. */
  | { kind: 'no_room'; why: string }
  /** The copy this key made has been deleted since. */
  | { kind: 'copy_deleted' }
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

function refusalOf(answer: ApiFailure): CopyResult {
  if (answer.kind !== 'conflict') {
    return failureOf(answer);
  }
  if (answer.companyLimit) {
    return { kind: 'no_room', why: answer.companyLimit.message };
  }
  return answer.paths?.includes('body.key') ? { kind: 'copy_deleted' } : failureOf(answer);
}

/** Makes a draft with all that is in the course, and nothing of its learners. */
export async function makeCopy(
  id: unknown,
  shownPhoto: unknown,
  key?: unknown,
): Promise<CopyResult> {
  const params = CourseParams.safeParse({ courseId: id });
  const shown = CoverPhoto.optional().safeParse(shownPhoto);
  const body = CopyCourseBody.safeParse({ key });
  if (!params.success || !shown.success || !body.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await copyCourse(params.data.courseId, body.data.key);
  if (!answer.ok) {
    return refusalOf(answer);
  }
  await keepPhoto(answer.data, shown.data);
  revalidatePath(COURSES_PATH);
  revalidatePath(OWN_PATH);
  return { kind: 'copied', id: answer.data.id };
}
