import 'server-only';
import { WaitingChangeParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { decideOnChange, type Decision } from '../../../../_api/waiting-changes';
import { coursePath } from '../_course/model';
import { failureOf, type Failure } from './outcome';

export type DecideResult =
  | { kind: 'applied' }
  | { kind: 'discarded' }
  /** The course is no longer as the change was made from, or the change no longer fits it. */
  | { kind: 'conflict' }
  | Failure;

const isDecision = (value: unknown): value is Decision => value === 'apply' || value === 'discard';

/** Applies or discards one change that waits. */
export async function decideOnWaiting(
  courseId: unknown,
  changeId: unknown,
  decision: unknown,
): Promise<DecideResult> {
  const params = WaitingChangeParams.safeParse({ courseId, changeId });
  if (!params.success || !isDecision(decision)) {
    return { kind: 'failed', requestId: null };
  }
  const { courseId: course, changeId: change } = params.data;
  const answer = await decideOnChange(course, change, decision);
  revalidatePath(coursePath(course));
  return answer.ok ? { kind: answer.data.state } : failureOf(answer);
}
