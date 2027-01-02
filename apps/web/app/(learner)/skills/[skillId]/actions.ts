'use server';

import { MySkillParams, MySkillPlanStep } from '@open-lms/contracts';
import { readMySkillPlan, stepInMyPlan } from '../../../_api/skill-plans';
import type { PlanAnswer } from '../../../_skill-plan/model';

/** One step in the signed-in person's own plan. */
export async function stepInPlan(skillId: unknown, input: unknown): Promise<PlanAnswer> {
  const params = MySkillParams.safeParse({ skillId });
  const step = MySkillPlanStep.safeParse(input);
  if (!params.success || !step.success) {
    return { kind: 'failed' };
  }
  const result = await stepInMyPlan(params.data.skillId, step.data);
  if (result.ok) {
    return { kind: 'saved', plan: result.data.plan };
  }
  if (result.failure.code !== 'conflict') {
    return { kind: 'failed' };
  }
  const now = await readMySkillPlan(params.data.skillId);
  return now.ok ? { kind: 'changed', plan: now.data.plan } : { kind: 'failed' };
}
