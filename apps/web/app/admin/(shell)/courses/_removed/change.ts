import 'server-only';
import { ItemParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure } from '../../../../_api/admin-call';
import { restoreRemovedItem } from '../../../../_api/removed-items';
import { failureOf, type Failure } from '../_actions/outcome';
import { contentPath, coursePath } from '../_course/model';
import { COURSES_PATH } from '../_list/list-state';

/** What keeps a lesson out: no room, or something that learners of a published course would meet. */
export type InTheWay = 'module_full' | 'course_full' | 'no_length' | 'not_openable';

export type RestoreLessonResult =
  /** `module`: the name of the one it is in now. */
  { kind: 'restored'; module: string } | { kind: 'in_the_way'; why: InTheWay } | Failure;

const BY_PATH: Readonly<Record<string, InTheWay>> = {
  moduleId: 'module_full',
  courseId: 'course_full',
  durationSeconds: 'no_length',
};

function refusalOf(answer: ApiFailure, itemId: string): RestoreLessonResult {
  const path = answer.kind === 'conflict' ? answer.paths?.[0] : undefined;
  const why = path === itemId ? 'not_openable' : BY_PATH[path ?? ''];
  return why ? { kind: 'in_the_way', why } : failureOf(answer);
}

/** Brings a lesson back into its course. A server action can be called with anything. */
export async function restoreLesson(
  course: unknown,
  lesson: unknown,
): Promise<RestoreLessonResult> {
  const params = ItemParams.safeParse({ courseId: course, itemId: lesson });
  if (!params.success) {
    return { kind: 'failed', requestId: null };
  }
  const { courseId, itemId } = params.data;
  const answer = await restoreRemovedItem(courseId, itemId);
  // Also when it is not there any more: then the list on screen is old.
  if (answer.ok || answer.kind === 'not_found') {
    const paths = [coursePath(courseId), contentPath(courseId), COURSES_PATH];
    paths.forEach((path) => revalidatePath(path));
  }
  return answer.ok
    ? { kind: 'restored', module: answer.data.modules.at(-1)?.title ?? '' }
    : refusalOf(answer, itemId);
}
