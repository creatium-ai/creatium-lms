import 'server-only';
import {
  LessonMarkParams,
  MarkLessonBody,
  UndoLessonBody,
  type LessonStanding,
} from '@open-lms/contracts';
import type { ApiResult } from '../../../../_api/admin-call';
import { markLessonCompleted, takeBackLessonMark } from '../../../../_api/lesson-mark';
import { failureOf, type Failure } from './outcome';

/** `completed` is how the lesson stands now: also after an undo, when they finished it themselves. */
export type LessonMarkResult = { kind: 'done'; completed: boolean } | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

const resultOf = (answer: ApiResult<LessonStanding>): LessonMarkResult =>
  answer.ok ? { kind: 'done', completed: answer.data.completed } : failureOf(answer);

/** Says that one person has completed one lesson, and why. */
export async function markLesson(lesson: unknown, reason: unknown): Promise<LessonMarkResult> {
  const params = LessonMarkParams.safeParse(lesson);
  const body = MarkLessonBody.safeParse({ reason });
  return params.success && body.success
    ? resultOf(await markLessonCompleted(params.data, body.data))
    : BROKEN;
}

/** Takes such a mark back: the one the sender saw, and no other. */
export async function unmarkLesson(lesson: unknown, markId: unknown): Promise<LessonMarkResult> {
  const params = LessonMarkParams.safeParse(lesson);
  const body = UndoLessonBody.safeParse({ markId });
  return params.success && body.success
    ? resultOf(await takeBackLessonMark(params.data, body.data))
    : BROKEN;
}
