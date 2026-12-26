import 'server-only';
import {
  ChangeEnrolmentBody,
  ChangeEnrolmentRuleBody,
  EnrolmentParams,
  EnrolmentRuleParams,
} from '@open-lms/contracts';
import type { ApiFailure, ApiResult } from '../../../../_api/admin-call';
import { changeOwnDue } from '../../../../_api/courses';
import { changeRuleDue } from '../../../../_api/enrolment-rules';
import { failureOf, type Failure } from './outcome';

/** `past`: the date has passed. `moved`: somebody changed it since the sender saw it. */
export type DueResult = { kind: 'done' } | { kind: 'past' } | { kind: 'moved' } | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

export const isPast = (failure: ApiFailure): boolean =>
  failure.kind === 'invalid' && failure.paths.includes('body.due.at');

export const isMoved = (failure: ApiFailure): boolean =>
  failure.kind === 'conflict' && (failure.paths ?? []).includes('body.dueWas');

function resultOf(answer: ApiResult<unknown>): DueResult {
  if (answer.ok) {
    return { kind: 'done' };
  }
  if (isMoved(answer)) {
    return { kind: 'moved' };
  }
  return isPast(answer) ? { kind: 'past' } : failureOf(answer);
}

/** Another due date, or none, for a group or team. `was` is the one the sender saw. */
export async function setRuleDue(
  courseId: unknown,
  ruleId: unknown,
  due: unknown,
  was: unknown,
): Promise<DueResult> {
  const params = EnrolmentRuleParams.safeParse({ courseId, ruleId });
  const body = ChangeEnrolmentRuleBody.safeParse({ due, dueWas: was });
  if (!params.success || !body.data?.dueWas) {
    return BROKEN;
  }
  const { courseId: course, ruleId: rule } = params.data;
  return resultOf(await changeRuleDue(course, rule, body.data.due, body.data.dueWas));
}

/** Another due date, or none, for one person enrolled by hand. `was` is the one the sender saw. */
export async function setOwnDue(
  courseId: unknown,
  userId: unknown,
  due: unknown,
  was: unknown,
): Promise<DueResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  const body = ChangeEnrolmentBody.safeParse({ due, dueWas: was });
  if (!params.success || !body.data?.due || !body.data.dueWas) {
    return BROKEN;
  }
  const { courseId: course, userId: person } = params.data;
  return resultOf(await changeOwnDue(course, person, body.data.due, body.data.dueWas));
}
