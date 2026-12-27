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
export type RestoreResult = ({ kind: 'restored' } & NotAsBefore) | Failure;
export type ForGoodResult =
  | { kind: 'gone_for_good' }
  /** Somebody restored it and deleted it again since it was seen. It is still there. */
  | { kind: 'deleted_again' }
  | Failure;

const PATHS = [DELETED_PATH, COURSES_PATH, OWN_PATH] as const;

const FAILED = { kind: 'failed', requestId: null } as const;

const wasDeletedAgain = (answer: ApiFailure): boolean =>
  answer.kind === 'conflict' && (answer.paths ?? []).includes('query.deletion');

/** `isNewer`: what is there now is another deletion than the one asked for. */
type Changed<T> = { ok: true; data: T } | { ok: false; failure: Failure; isNewer: boolean };

/** A server action can be called with anything, so the id is read like any other input. */
async function changed<T>(
  id: unknown,
  change: (id: string) => Promise<ApiResult<T>>,
): Promise<Changed<T>> {
  const params = CourseParams.safeParse({ courseId: id });
  if (!params.success) {
    return { ok: false, failure: FAILED, isNewer: false };
  }
  const answer = await change(params.data.courseId);
  const isNewer = !answer.ok && wasDeletedAgain(answer);
  // Also when it is not there any more, or is another one: then the list on screen is old.
  if (answer.ok || isNewer || answer.kind === 'not_found') {
    PATHS.forEach((path) => revalidatePath(path));
  }
  return answer.ok ? answer : { ok: false, failure: failureOf(answer), isNewer };
}

/** Brings a deleted course back as a draft. */
export async function restoreDeleted(id: unknown): Promise<RestoreResult> {
  const result = await changed(id, restoreCourse);
  if (!result.ok) {
    return result.failure;
  }
  const { lost, toolRemoved } = result.data;
  return { kind: 'restored', lost, toolRemoved };
}

/** Deletes it now, without waiting for its days to pass: the deletion that was seen, no newer one. */
export async function deleteForGood(id: unknown, deletion: unknown): Promise<ForGoodResult> {
  const seen = ForGoodQuery.safeParse({ deletion });
  if (!seen.success) {
    return FAILED;
  }
  const result = await changed(id, (known) => deleteCourseForGood(known, seen.data.deletion));
  if (result.ok) {
    return { kind: 'gone_for_good' };
  }
  return result.isNewer ? { kind: 'deleted_again' } : result.failure;
}
