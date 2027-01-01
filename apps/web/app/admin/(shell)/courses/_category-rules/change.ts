import 'server-only';
import {
  CategoryRuleCountBody,
  CategoryRuleParams,
  NewCategoryRuleBody,
  type CategoryRuleCount,
} from '@open-lms/contracts';
import {
  countCategoryRule,
  createCategoryRule,
  deleteCategoryRule,
} from '../../../../_api/category-rules';
import { isPast } from '../_actions/due';
import { failureOf, type Failure } from '../_actions/outcome';

export type Refused = { kind: 'past' } | Failure;
export type CountAnswer = ({ kind: 'counted' } & CategoryRuleCount) | Failure;
export type SaveAnswer = { kind: 'saved'; created: boolean } | Refused;
export type RemoveAnswer = { kind: 'done' } | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

export async function countRule(input: unknown): Promise<CountAnswer> {
  const body = CategoryRuleCountBody.safeParse(input);
  if (!body.success) {
    return BROKEN;
  }
  const answer = await countCategoryRule(body.data);
  return answer.ok ? { kind: 'counted', ...answer.data } : failureOf(answer);
}

export async function saveRule(input: unknown): Promise<SaveAnswer> {
  const body = NewCategoryRuleBody.safeParse(input);
  if (!body.success) {
    return BROKEN;
  }
  const answer = await createCategoryRule(body.data);
  if (answer.ok) {
    return { kind: 'saved', created: answer.data.created };
  }
  return isPast(answer) ? { kind: 'past' } : failureOf(answer);
}

export async function removeRule(ruleId: unknown): Promise<RemoveAnswer> {
  const params = CategoryRuleParams.safeParse({ ruleId });
  if (!params.success) {
    return BROKEN;
  }
  const answer = await deleteCategoryRule(params.data.ruleId);
  // Somebody else removed it: that is what was asked for.
  return answer.ok || answer.kind === 'not_found' ? { kind: 'done' } : failureOf(answer);
}
