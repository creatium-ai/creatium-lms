import 'server-only';
import { EnrolmentParams, MarkCompleteBody, type Enrolment } from '@open-lms/contracts';
import type { ApiResult } from '../../../../_api/admin-call';
import { markCompleted, takeBackMark } from '../../../../_api/completion-mark';
import { failureOf, type Failure } from './outcome';

/** `to_come`: the day is later than today. `completedAt` is what the course has now. */
export type MarkResult =
  { kind: 'done'; completedAt: string | null } | { kind: 'to_come' } | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

function resultOf(answer: ApiResult<Enrolment>): MarkResult {
  if (answer.ok) {
    return { kind: 'done', completedAt: answer.data.completedAt };
  }
  const isToCome = answer.kind === 'invalid' && answer.paths.includes('body.day');
  return isToCome ? { kind: 'to_come' } : failureOf(answer);
}

/** Says that one person has completed the course, with a day and a reason. */
export async function markLearner(
  courseId: unknown,
  userId: unknown,
  mark: unknown,
): Promise<MarkResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  const body = MarkCompleteBody.safeParse(mark);
  return params.success && body.success
    ? resultOf(await markCompleted(params.data, body.data))
    : BROKEN;
}

/** Takes such a mark back. */
export async function unmarkLearner(courseId: unknown, userId: unknown): Promise<MarkResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  return params.success ? resultOf(await takeBackMark(params.data)) : BROKEN;
}
