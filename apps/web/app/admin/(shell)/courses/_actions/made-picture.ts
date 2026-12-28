import 'server-only';
import {
  CourseParams,
  MadePictureQuery,
  type PictureBody,
  type MadePicture,
  type MadePictureProblem,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure } from '../../../../_api/admin-call';
import { fetchCourse } from '../../../../_api/courses';
import { fetchMadePicture, orderMadePicture } from '../../../../_api/made-pictures';
import { mayBeDone } from '../../../../_api/may-be-done';
import { coursePath } from '../_course/model';
import { COURSES_PATH } from '../_list/list-state';

export type MakingAnswer =
  | { kind: 'making'; orderId?: string }
  | { kind: 'busy' | 'noPreview' }
  | { kind: 'preview'; picture: PictureBody }
  /** It is the course's picture now, under this version. */
  | { kind: 'made'; coverVersion: string }
  | { kind: 'failed'; problem: MadePictureProblem };

const FAILED = { kind: 'failed', problem: 'failed' } as const;

/** No answer says nothing about the picture, so the next question may still find it. */
const unanswered = (failure: ApiFailure): MakingAnswer =>
  mayBeDone(failure) || failure.kind === 'unavailable' ? { kind: 'making' } : FAILED;

async function answerOf(
  courseId: string,
  { state, problem, preview, orderId }: MadePicture,
): Promise<MakingAnswer> {
  if (state === 'making') {
    return orderId ? { kind: 'making', orderId } : { kind: 'making' };
  }
  if (state !== 'made') {
    return { kind: 'failed', problem: problem ?? 'failed' };
  }
  if (preview) {
    return { kind: 'preview', picture: preview };
  }
  const course = await fetchCourse(courseId);
  if (!course.ok || !course.data.coverVersion) {
    return { kind: 'noPreview' };
  }
  revalidatePath(COURSES_PATH);
  revalidatePath(coursePath(courseId));
  return { kind: 'made', coverVersion: course.data.coverVersion };
}

async function startPicture(courseId: string): Promise<MakingAnswer> {
  const order = await orderMadePicture(courseId);
  if (!order.ok) {
    return unanswered(order);
  }
  if (order.data.state === 'making' && !order.data.orderId) {
    return { kind: 'busy' };
  }
  return answerOf(courseId, order.data);
}

/** Starts a picture for a course (`make`), or asks how it is going. */
export async function madePicture(
  id: unknown,
  make: boolean,
  orderId?: string,
): Promise<MakingAnswer> {
  const params = CourseParams.safeParse({ courseId: id });
  const query = MadePictureQuery.safeParse({ orderId });
  if (!params.success || !query.success) {
    return FAILED;
  }
  const { courseId } = params.data;
  if (make) {
    return startPicture(courseId);
  }
  const answer = query.data.orderId
    ? await fetchMadePicture(courseId, undefined, query.data.orderId)
    : await fetchMadePicture(courseId);
  if (!answer.ok && answer.kind === 'error') {
    return { kind: 'making' };
  }
  return answer.ok ? answerOf(courseId, answer.data) : unanswered(answer);
}
