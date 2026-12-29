import 'server-only';
import {
  EnrolmentParams,
  MarkCompleteBody,
  UndoCompletionBody,
  type Enrolment,
} from '@open-lms/contracts';
import type { ApiResult } from '../../../../_api/admin-call';
import { markCompleted, takeBackMark } from '../../../../_api/completion-mark';
import { failureOf, type Failure } from './outcome';

/**
 * `to_come`: the day is later than today. `moved`: the course was marked, marked anew or undone
 * since the sender saw it. `completedAt` is what the course has now.
 */
export type MarkResult =
  { kind: 'done'; completedAt: string | null } | { kind: 'to_come' } | { kind: 'moved' } | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

function resultOf(answer: ApiResult<Enrolment>): MarkResult {
  if (answer.ok) {
    return { kind: 'done', completedAt: answer.data.completedAt };
  }
  if (answer.kind === 'conflict' && answer.paths?.includes('body.was')) {
    return { kind: 'moved' };
  }
  const isToCome = answer.kind === 'invalid' && answer.paths.includes('body.day');
  return isToCome ? { kind: 'to_come' } : failureOf(answer);
}

/** Says that one person has completed the course: a day, a reason, and the mark that was seen. */
export async function markLearner(
  courseId: unknown,
  userId: unknown,
  mark: unknown,
): Promise<MarkResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  const body = MarkCompleteBody.safeParse(mark);
  return params.success && body.success && body.data.was !== undefined
    ? resultOf(await markCompleted(params.data, body.data))
    : BROKEN;
}

/** Takes such a mark back: the one the sender saw, and no other. */
export async function unmarkLearner(
  courseId: unknown,
  userId: unknown,
  was: unknown,
): Promise<MarkResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  const seen = UndoCompletionBody.safeParse({ was }).data?.was;
  return params.success && seen ? resultOf(await takeBackMark(params.data, seen)) : BROKEN;
}
