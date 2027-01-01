'use server';

import { type SkillPlan, SkillPlanParams, SkillPlanStep } from '@open-lms/contracts';
import { fetchSkillPlan, stepInSkillPlan } from '../../../../_api/skill-plans';
import type { PlanAnswer } from '../../../../_skill-plan/model';

/** One plan with its history. `undefined`: it could not be read. */
export async function readPlan(
  id: unknown,
  skillId: unknown,
): Promise<SkillPlan | null | undefined> {
  const params = SkillPlanParams.safeParse({ id, skillId });
  if (!params.success) {
    return undefined;
  }
  const result = await fetchSkillPlan(params.data);
  return result.ok ? result.data.plan : undefined;
}

/** One step by the person who reviews it. */
export async function stepInPlanOf(
  id: unknown,
  skillId: unknown,
  input: unknown,
): Promise<PlanAnswer> {
  const params = SkillPlanParams.safeParse({ id, skillId });
  const step = SkillPlanStep.safeParse(input);
  if (!params.success || !step.success) {
    return { kind: 'failed' };
  }
  const result = await stepInSkillPlan(params.data, step.data);
  if (result.ok) {
    return { kind: 'saved', plan: result.data.plan };
  }
  if (result.kind !== 'conflict') {
    return { kind: 'failed' };
  }
  const now = await readPlan(id, skillId);
  return now === undefined ? { kind: 'failed' } : { kind: 'changed', plan: now };
}
