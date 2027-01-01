import 'server-only';
import {
  MySkillParams,
  type MySkillPlanStep,
  PersonSkillPlans,
  SkillPlanAnswer,
  type SkillPlanParams,
  type SkillPlanStep,
} from '@open-lms/contracts';
import type { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi, type ApiResult } from './call';

const mine = (skillId: string) => `/me/skills/${skillId}/plan`;
const ofPerson = (id: string) => `/progress/people/${encodeURIComponent(id)}/skill-plans`;
const one = ({ id, skillId }: z.infer<typeof SkillPlanParams>) => `${ofPerson(id)}/${skillId}`;

/** The signed-in person's plan for one skill. None for an address that is no skill's. */
export async function readMySkillPlan(skillId: string): Promise<ApiResult<SkillPlanAnswer>> {
  const params = MySkillParams.safeParse({ skillId });
  return params.success
    ? callApi({ method: 'GET', path: mine(params.data.skillId), shape: SkillPlanAnswer })
    : { ok: true, data: { plan: null } };
}

export const stepInMyPlan = (skillId: string, body: MySkillPlanStep) =>
  callApi({ method: 'POST', path: mine(skillId), body, shape: SkillPlanAnswer });

export const fetchSkillPlans = (personId: string) =>
  callAdminApi({ path: ofPerson(personId), shape: PersonSkillPlans });

export const fetchSkillPlan = (params: z.infer<typeof SkillPlanParams>) =>
  callAdminApi({ path: one(params), shape: SkillPlanAnswer });

export const stepInSkillPlan = (params: z.infer<typeof SkillPlanParams>, body: SkillPlanStep) =>
  callAdminApi({ path: one(params), method: 'POST', body, shape: SkillPlanAnswer });
