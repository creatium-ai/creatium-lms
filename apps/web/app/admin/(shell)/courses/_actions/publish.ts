import 'server-only';
import { CourseParams, PublishCourseBody } from '@open-lms/contracts';
import { setCoursePublished } from '../../../../_api/courses';
import { stateOf, type CourseState } from '../_course/model';
import { BROKEN, done } from './form-input';
import { failureOf, nothingShown, type Failure } from './outcome';

export type PublishResult =
  | { kind: 'done'; state: CourseState }
  /** The lessons are not the ones that were looked at. Nothing was published. */
  | { kind: 'modules_changed' }
  | Failure;

/**
 * Publishes what was `seen`, as the revision of its modules, or unpublishes. Unpublishing keeps
 * what learners did.
 */
export async function publishCourse(
  id: unknown,
  published: unknown,
  seen?: unknown,
): Promise<PublishResult> {
  const params = CourseParams.safeParse({ courseId: id });
  const body = PublishCourseBody.safeParse({ revision: seen });
  if (!params.success || !body.success || typeof published !== 'boolean') {
    return BROKEN;
  }
  const answer = await setCoursePublished(params.data.courseId, published, body.data.revision);
  if (!answer.ok) {
    if (answer.kind === 'modules_changed') {
      return { kind: answer.kind };
    }
    return nothingShown(answer) ? { kind: 'nothing_shown' } : failureOf(answer);
  }
  done(answer.data.id);
  return { kind: 'done', state: stateOf(answer.data) };
}
