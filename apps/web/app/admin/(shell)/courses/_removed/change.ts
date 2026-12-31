import 'server-only';
import { ItemParams, RestoreItemQuery } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import { moduleName } from '../../../../_api/module-name';
import { restoreRemovedItem } from '../../../../_api/removed-items';
import { failureOf, type Failure } from '../_actions/outcome';
import { contentPath, coursePath } from '../_course/model';
import { COURSES_PATH } from '../_list/list-state';
import { readRemoved, type PageResult } from './load';

/** What keeps a lesson out: no room, or something that learners of a published course would meet. */
export type InTheWay =
  'module_full' | 'course_full' | 'only_optional' | 'no_length' | 'not_openable';

export type RestoreLessonResult =
  /** `module`: the name of the one it is in now. */
  | { kind: 'restored'; module: string }
  | { kind: 'in_the_way'; why: InTheWay }
  /** It came back and was removed again since it was seen. `list`: the removed lessons now. */
  | { kind: 'removed_again' | 'restore_needs_confirmation'; list: PageResult }
  | Failure;

const BY_PATH: Readonly<Record<string, InTheWay>> = {
  moduleId: 'module_full',
  courseId: 'course_full',
  modules: 'only_optional',
  durationSeconds: 'no_length',
};

const Question = ItemParams.extend({
  removal: RestoreItemQuery.shape.removal.unwrap(),
  wasPublished: z.literal(true).optional(),
});

async function refusalOf(
  answer: ApiFailure,
  { courseId, itemId }: ItemParams,
): Promise<RestoreLessonResult> {
  const path = answer.kind === 'conflict' ? answer.paths?.[0] : undefined;
  if (path === 'query.wasPublished') {
    revalidatePath(coursePath(courseId));
    return { kind: 'restore_needs_confirmation', list: await readRemoved(courseId) };
  }
  if (path === 'query.removal') {
    return { kind: 'removed_again', list: await readRemoved(courseId) };
  }
  const why = path === itemId ? 'not_openable' : BY_PATH[path ?? ''];
  return why ? { kind: 'in_the_way', why } : failureOf(answer);
}

/**
 * Brings a lesson back into its course. `seen`: which removal of it the list on screen has. A
 * server action can be called with anything.
 */
export async function restoreLesson(
  course: unknown,
  lesson: unknown,
  seen: unknown,
  wasPublished?: unknown,
): Promise<RestoreLessonResult> {
  const question = Question.safeParse({
    courseId: course,
    itemId: lesson,
    removal: seen,
    wasPublished,
  });
  if (!question.success) {
    return { kind: 'failed', requestId: null };
  }
  const { courseId, itemId, removal } = question.data;
  const answer = await restoreRemovedItem(courseId, itemId, removal, question.data.wasPublished);
  // Also when it is not there any more: then the list on screen is old.
  if (answer.ok || answer.kind === 'not_found') {
    const paths = [coursePath(courseId), contentPath(courseId), COURSES_PATH];
    paths.forEach((path) => revalidatePath(path));
  }
  if (!answer.ok) {
    return refusalOf(answer, question.data);
  }
  const { modules } = answer.data;
  const last = modules.at(-1);
  return { kind: 'restored', module: last ? moduleName(last.title, modules.length) : '' };
}
