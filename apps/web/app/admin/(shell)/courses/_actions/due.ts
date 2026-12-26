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

/** `past`: the date has passed. */
export type DueResult = { kind: 'done' } | { kind: 'past' } | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

export const isPast = (failure: ApiFailure): boolean =>
  failure.kind === 'invalid' && failure.paths.includes('body.due.at');

function resultOf(answer: ApiResult<unknown>): DueResult {
  if (answer.ok) {
    return { kind: 'done' };
  }
  return isPast(answer) ? { kind: 'past' } : failureOf(answer);
}

/** Another due date, or none, for a group or team that has the course. */
export async function setRuleDue(
  courseId: unknown,
  ruleId: unknown,
  due: unknown,
): Promise<DueResult> {
  const params = EnrolmentRuleParams.safeParse({ courseId, ruleId });
  const body = ChangeEnrolmentRuleBody.safeParse({ due });
  return params.success && body.success
    ? resultOf(await changeRuleDue(params.data.courseId, params.data.ruleId, body.data.due))
    : BROKEN;
}

/** Another due date, or none, for one person who was enrolled by hand. */
export async function setOwnDue(
  courseId: unknown,
  userId: unknown,
  due: unknown,
): Promise<DueResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  const body = ChangeEnrolmentBody.safeParse({ due });
  return params.success && body.success && body.data.due
    ? resultOf(await changeOwnDue(params.data.courseId, params.data.userId, body.data.due))
    : BROKEN;
}
