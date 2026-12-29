import 'server-only';
import { CourseParams, ForGoodQuery, type RestoredCourse } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../_api/admin-call';
import { deleteCourseForGood, restoreCourse } from '../../../../_api/deleted-courses';
import { failureOf, type Failure } from '../_actions/outcome';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { DELETED_PATH } from './deleted-state';

/** What is different from before it was deleted. */
export type NotAsBefore = Omit<RestoredCourse, 'course'>;
/** Somebody restored it and deleted it again since it was seen. It is still there. */
type NotDone = { kind: 'deleted_again' } | Failure;
export type RestoreResult = ({ kind: 'restored' } & NotAsBefore) | NotDone;
export type ForGoodResult = { kind: 'gone_for_good' } | NotDone;

const PATHS = [DELETED_PATH, COURSES_PATH, OWN_PATH] as const;

const Asked = CourseParams.extend(ForGoodQuery.shape);

const FAILED = { kind: 'failed', requestId: null } as const;

const wasDeletedAgain = (answer: ApiFailure): boolean =>
  answer.kind === 'conflict' && (answer.paths ?? []).includes('query.deletion');

type Changed<T> = { ok: true; data: T } | { ok: false; why: NotDone };

/**
 * Changes the deletion that was seen, no newer one. A server action can be called with anything, so
 * both are read like any other input.
 */
async function changed<T>(
  id: unknown,
  seen: unknown,
  change: (id: string, deletion: string) => Promise<ApiResult<T>>,
): Promise<Changed<T>> {
  const asked = Asked.safeParse({ courseId: id, deletion: seen });
  if (!asked.success) {
    return { ok: false, why: FAILED };
  }
  const answer = await change(asked.data.courseId, asked.data.deletion);
  const isNewer = !answer.ok && wasDeletedAgain(answer);
  // Also when it is not there any more, or is another one: then the list on screen is old.
  if (answer.ok || isNewer || answer.kind === 'not_found') {
    PATHS.forEach((path) => revalidatePath(path));
  }
  if (answer.ok) {
    return answer;
  }
  return { ok: false, why: isNewer ? { kind: 'deleted_again' } : failureOf(answer) };
}

/** Brings a deleted course back as a draft. */
export async function restoreDeleted(id: unknown, deletion: unknown): Promise<RestoreResult> {
  const result = await changed(id, deletion, (one, seen) => restoreCourse(one, seen));
  if (!result.ok) {
    return result.why;
  }
  const { lost, toolRemoved, lessonsWithoutTool } = result.data;
  return { kind: 'restored', lost, toolRemoved, lessonsWithoutTool };
}

/** Deletes it now, without waiting for its days to pass. */
export async function deleteForGood(id: unknown, deletion: unknown): Promise<ForGoodResult> {
  const result = await changed(id, deletion, (one, seen) => deleteCourseForGood(one, seen));
  return result.ok ? { kind: 'gone_for_good' } : result.why;
}
