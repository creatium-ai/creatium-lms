// Skill plans: a level to reach that a person and who reviews them agree on. As in the real API,
// a step from an older plan is refused, and nothing here changes a level.
import {
  MySkillPlanStep,
  SkillPlanStep,
  type PersonSkillPlans,
  type SkillPlan,
  type SkillPlanAnswer,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { CROWD } from './courses-data.ts';
import { ok, refuse, type Answer as LearnerAnswer } from './learning.ts';
import { seedPeople } from './people-data.ts';
import { SKILL_IDS, SKILL_NAMES } from './profiles.ts';
import type { Session } from './sessions.ts';

type Side = SkillPlan['offeredBy'];
type Plans = Map<string, SkillPlan>;
type Stepped = SkillPlan | 'conflict';
const DAY = '2026-12-15T09:00:00.000Z';

/** The one person of the people page whose skills were scored. */
export const scoredPerson = (): string | undefined => seedPeople().slice(-CROWD)[2]?.id;

const STATE = { target: 'offered', agree: 'agreed', end: 'ended' } as const;

function fits(plan: SkillPlan | undefined, step: SkillPlanStep, by: Side): boolean {
  if (step.revision !== (plan?.revision ?? 0)) {
    return false;
  }
  if (step.step === 'target') {
    return true;
  }
  const isOpen = plan !== undefined && plan.state !== 'ended';
  return isOpen && (step.step !== 'agree' || (plan.state === 'offered' && plan.offeredBy !== by));
}

const levelIn = (step: SkillPlanStep, plan: SkillPlan | undefined): number | undefined =>
  step.step === 'target' ? step.targetLevel : plan?.targetLevel;

const entryOf = (
  step: SkillPlanStep,
  by: Side,
  targetLevel: number,
): SkillPlan['entries'][number] => ({
  number: step.revision + 1,
  step: step.step,
  by,
  name: null,
  targetLevel,
  level: 2,
  courses: [],
  note: 'note' in step ? (step.note ?? null) : null,
  at: DAY,
});

/** Where the plan stands after the step. */
function standing(step: SkillPlanStep, plan: SkillPlan | undefined, by: Side) {
  const before = plan ?? { state: 'offered' as const, offeredBy: by };
  return {
    state: step.step === 'note' ? before.state : STATE[step.step],
    offeredBy: step.step === 'target' ? by : before.offeredBy,
  };
}

function stepIn(plans: Plans, skillId: string, step: SkillPlanStep, by: Side): Stepped {
  const plan = plans.get(skillId);
  const skill = SKILL_NAMES.find(({ id }) => id === skillId);
  const targetLevel = levelIn(step, plan);
  if (!skill || targetLevel === undefined || !fits(plan, step, by)) {
    return 'conflict';
  }
  const next: SkillPlan = {
    skill,
    targetLevel,
    ...standing(step, plan, by),
    level: 2,
    revision: step.revision + 1,
    entries: [entryOf(step, by, targetLevel), ...(plan?.entries ?? [])],
    more: false,
  };
  plans.set(skillId, next);
  return next;
}

// What a learner with measured skills finds: their reviewer suggested a level for one of them.
const mine = new WeakMap<Session, Plans>();
function plansOf(session: Session): Plans {
  const known = mine.get(session);
  if (known) {
    return known;
  }
  const plans: Plans = new Map();
  const note = 'Ready for larger deals';
  if (session.profile.skills.length > 0) {
    stepIn(
      plans,
      SKILL_IDS.negotiation,
      { step: 'target', revision: 0, targetLevel: 4, note },
      'reviewer',
    );
  }
  mine.set(session, plans);
  return plans;
}

const answer = (plan: SkillPlan | undefined): SkillPlanAnswer => ({ plan: plan ?? null });

export const readMyPlan = (session: Session, skillId: string): LearnerAnswer =>
  ok(answer(plansOf(session).get(skillId)));

export function stepInMyPlan(session: Session, skillId: string, body: unknown): LearnerAnswer {
  const step = MySkillPlanStep.safeParse(body);
  if (!step.success) {
    return refuse(400, 'validation_failed');
  }
  const plan = stepIn(plansOf(session), skillId, step.data, 'learner');
  return plan === 'conflict' ? refuse(409, 'conflict') : ok(answer(plan));
}

const reviewed = new Map<string, Plans>();
function plansFor(token: string, personId: string): Plans {
  const key = `${token} ${personId}`;
  const plans: Plans = reviewed.get(key) ?? new Map();
  reviewed.set(key, plans);
  return plans;
}

export function listPlans(token: string, personId: string): Answer {
  const plans = plansFor(token, personId);
  const skills = personId === scoredPerson() ? SKILL_NAMES.filter(({ id }) => !plans.has(id)) : [];
  const body: PersonSkillPlans = {
    plans: [...plans.values()].map(({ skill, targetLevel, state, offeredBy, level, revision }) => ({
      skill,
      targetLevel,
      state,
      offeredBy,
      level,
      revision,
    })),
    skills,
    canChange: true,
  };
  return { status: 200, body };
}

export const readPlan = (token: string, personId: string, skillId: string): Answer => ({
  status: 200,
  body: answer(plansFor(token, personId).get(skillId)),
});

export function stepInPlan(
  token: string,
  [personId, skillId]: readonly [string, string],
  body: unknown,
): Answer {
  const step = SkillPlanStep.safeParse(body);
  if (!step.success) {
    return failure('validation_failed');
  }
  const plan = stepIn(plansFor(token, personId), skillId, step.data, 'reviewer');
  return plan === 'conflict' ? failure('conflict') : { status: 200, body: answer(plan) };
}
