import 'server-only';
import { CourseParams, type RestoredCourse } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiResult } from '../../../../_api/admin-call';
import { deleteCourseForGood, restoreCourse } from '../../../../_api/deleted-courses';
import { failureOf, type Failure } from '../_actions/outcome';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { DELETED_PATH } from './deleted-state';

export type RestoreResult = { kind: 'restored'; lost: RestoredCourse['lost'] } | Failure;
export type ForGoodResult = { kind: 'gone_for_good' } | Failure;

const PATHS = [DELETED_PATH, COURSES_PATH, OWN_PATH] as const;

/** A server action can be called with anything, so the id is read like any other input. */
async function changed<T>(
  id: unknown,
  change: (id: string) => Promise<ApiResult<T>>,
): Promise<{ ok: true; data: T } | { ok: false; failure: Failure }> {
  const params = CourseParams.safeParse({ courseId: id });
  if (!params.success) {
    return { ok: false, failure: { kind: 'failed', requestId: null } };
  }
  const answer = await change(params.data.courseId);
  // Also when it is not there any more: then the list on screen is old.
  if (answer.ok || answer.kind === 'not_found') {
    PATHS.forEach((path) => revalidatePath(path));
  }
  return answer.ok ? answer : { ok: false, failure: failureOf(answer) };
}

/** Brings a deleted course back as a draft. */
export async function restoreDeleted(id: unknown): Promise<RestoreResult> {
  const result = await changed(id, restoreCourse);
  return result.ok ? { kind: 'restored', lost: result.data.lost } : result.failure;
}

/** Deletes it now, without waiting for its days to pass. */
export async function deleteForGood(id: unknown): Promise<ForGoodResult> {
  const result = await changed(id, deleteCourseForGood);
  return result.ok ? { kind: 'gone_for_good' } : result.failure;
}
