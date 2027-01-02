import type { SkillPlan, SkillPlanStep } from '@open-lms/contracts';

/** Who is looking at the plan. */
export type Side = SkillPlan['offeredBy'];

type WithoutRevision<T> = T extends unknown ? Omit<T, 'revision'> : never;
/** What somebody asks for; the plan they see says from which revision. */
export type Step = WithoutRevision<SkillPlanStep>;

/** `changed`: somebody else was first, and this is the plan as it is now. */
export type PlanAnswer = { kind: 'saved' | 'changed'; plan: SkillPlan | null } | { kind: 'failed' };

export const isOpen = (plan: SkillPlan | null): plan is SkillPlan =>
  plan !== null && plan.state !== 'ended';

/** Whether this side is the one that has to agree. */
export const canAgree = (plan: SkillPlan, side: Side): boolean =>
  plan.state === 'offered' && plan.offeredBy !== side;
