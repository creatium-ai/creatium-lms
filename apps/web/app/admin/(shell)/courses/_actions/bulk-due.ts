import 'server-only';
import {
  BULK_DUE_CHANGED,
  BULK_DUE_TOO_MANY,
  BulkDueBody,
  BulkDueCheckBody,
  CourseParams,
  type BulkDueCheck,
  type BulkDueSaved,
} from '@open-lms/contracts';
import type { ApiFailure } from '../../../../_api/admin-call';
import { changeDueDates, checkDueDates } from '../../../../_api/bulk-due';
import { failureOf, type Failure } from './outcome';

/** `past`: the day is over. `too_many`: more people than one change may move. */
export type BulkRefusal = { kind: 'past' } | { kind: 'too_many' } | Failure;

export type BulkCheckResult = { kind: 'checked'; check: BulkDueCheck } | BulkRefusal;

/** `moved`: the people or their dates are not what the check said. */
export type BulkSaveResult = ({ kind: 'done' } & BulkDueSaved) | { kind: 'moved' } | BulkRefusal;

const BROKEN = { kind: 'failed', requestId: null } as const;

function refusalOf(answer: ApiFailure): BulkRefusal {
  const names = (path: string) => answer.kind === 'invalid' && answer.paths.includes(path);
  if (names('body.due.at')) {
    return { kind: 'past' };
  }
  return names(BULK_DUE_TOO_MANY) ? { kind: 'too_many' } : failureOf(answer);
}

/** What another due date for these people would do. Changes nothing. */
export async function checkBulkDue(courseId: unknown, change: unknown): Promise<BulkCheckResult> {
  const params = CourseParams.safeParse({ courseId });
  const body = BulkDueCheckBody.safeParse(change);
  if (!params.success || !body.success) {
    return BROKEN;
  }
  const answer = await checkDueDates(params.data.courseId, body.data);
  return answer.ok ? { kind: 'checked', check: answer.data } : refusalOf(answer);
}

/** Changes the due dates that were checked: all of them, or none. */
export async function applyBulkDue(courseId: unknown, change: unknown): Promise<BulkSaveResult> {
  const params = CourseParams.safeParse({ courseId });
  const body = BulkDueBody.safeParse(change);
  if (!params.success || !body.success) {
    return BROKEN;
  }
  const answer = await changeDueDates(params.data.courseId, body.data);
  if (answer.ok) {
    return { kind: 'done', ...answer.data };
  }
  return answer.kind === 'conflict' && answer.paths?.includes(BULK_DUE_CHANGED)
    ? { kind: 'moved' }
    : refusalOf(answer);
}
