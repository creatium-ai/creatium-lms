import { and, eq } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { covers } from '../courses/person-in-scope.js';
import { listMySkillCourses } from '../courses/skill-evidence.js';
import {
  learnerSkillLevels as levels,
  skillPlanEntries as entries,
  skillPlans as plans,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { hasSkill, type PlanKey } from './read.js';

type Plan = typeof plans.$inferSelect;
const COURSES_MOST = 100;

export interface SkillPlanChange {
  step: (typeof entries.$inferSelect)['step'];
  /** What the sender saw; 0 for no plan yet. */
  revision: number;
  targetLevel?: number;
  note?: string;
}

interface Asked extends SkillPlanChange {
  /** Who the sender may reach. Left out: it is their own plan. */
  scope?: UnitScope;
  userId: string;
  skillId: string;
}

/**
 * `own`: nobody is the reviewer of their own plan. `changed`: there is a newer entry. `not_now`:
 * the step does not fit the plan, such as agreeing with one's own offer. Nothing was changed.
 */
export type SkillPlanResult =
  'saved' | 'not_found' | 'own' | 'missing_skill' | 'changed' | 'not_now';

const ofPlan = ({ organisationId, userId, skillId }: PlanKey) =>
  and(
    eq(plans.organisationId, organisationId),
    eq(plans.userId, userId),
    eq(plans.skillId, skillId),
  );

/** A target starts a plan, changes its level or opens an ended one again. */
function fits(plan: Plan | undefined, step: SkillPlanChange['step'], byLearner: boolean): boolean {
  if (step === 'target') {
    return true;
  }
  if (!plan || plan.state === 'ended') {
    return false;
  }
  return step !== 'agree' || (plan.state === 'offered' && plan.offeredByLearner !== byLearner);
}

type Next = Partial<Pick<Plan, 'targetLevel' | 'state' | 'offeredByLearner'>>;

/** What the plan is after the step. A note changes only its number. */
function after(plan: Plan | undefined, change: SkillPlanChange, byLearner: boolean): Next {
  const { step, targetLevel } = change;
  if (step === 'target') {
    return { targetLevel, state: 'offered', offeredByLearner: byLearner };
  }
  const state = { agree: 'agreed', note: plan?.state, end: 'ended' } as const;
  return { state: state[step] };
}

/** False when somebody made the plan in the meantime. */
async function savePlan(
  tx: Transaction,
  key: PlanKey,
  plan: Plan | undefined,
  next: Next,
): Promise<Plan | undefined> {
  if (plan) {
    const revision = plan.revision + 1;
    const [saved] = await tx
      .update(plans)
      .set({ ...next, revision })
      .where(ofPlan(key))
      .returning();
    return saved;
  }
  const { targetLevel, offeredByLearner = true } = next;
  if (targetLevel === undefined) {
    return undefined;
  }
  const [made] = await tx
    .insert(plans)
    .values({ ...key, targetLevel, offeredByLearner })
    .onConflictDoNothing()
    .returning();
  return made;
}

async function levelOf(tx: Transaction, { organisationId, userId, skillId }: PlanKey) {
  const [found] = await tx
    .select({ level: levels.level })
    .from(levels)
    .where(
      and(
        eq(levels.organisationId, organisationId),
        eq(levels.userId, userId),
        eq(levels.skillId, skillId),
      ),
    );
  return found?.level ?? null;
}

/** With a note goes what the person had finished by then, so that it can be read later. */
async function finishedFor(tx: Transaction, { skillId, ...learner }: PlanKey): Promise<string[]> {
  const courses = await listMySkillCourses(tx, learner, skillId, COURSES_MOST);
  return courses.filter(({ state }) => state === 'completed').map(({ title }) => title);
}

async function keepEntry(
  tx: Transaction,
  actor: AuditActor,
  key: PlanKey,
  { step, note, ...plan }: Plan & Pick<SkillPlanChange, 'step' | 'note'>,
): Promise<void> {
  await tx.insert(entries).values({
    ...key,
    number: plan.revision,
    step,
    byLearner: actor.id === key.userId,
    byId: actor.id,
    targetLevel: plan.targetLevel,
    level: await levelOf(tx, key),
    courses: step === 'note' ? await finishedFor(tx, key) : [],
    note: note ?? null,
  });
  await recordAudit(tx, actor, {
    action: 'person.skill_plan_changed',
    targetId: key.userId,
    details: {},
  });
}

type Refused = Exclude<SkillPlanResult, 'saved'>;

/** Asked once the plan is held, for what changed while this waited. */
async function refusalOf(
  tx: Transaction,
  key: PlanKey,
  plan: Plan | undefined,
  { scope, step, revision }: Asked,
): Promise<Refused | undefined> {
  if (scope && !(await covers(tx, scope, key.userId))) {
    return 'not_found';
  }
  if ((plan?.revision ?? 0) !== revision) {
    return 'changed';
  }
  if (!fits(plan, step, scope === undefined)) {
    return 'not_now';
  }
  return plan || (await hasSkill(tx, key)) ? undefined : 'missing_skill';
}

/** One step by the person or by who reviews them. It changes the plan and never a level. */
export async function changeSkillPlan(
  db: Database,
  actor: AuditActor,
  asked: Asked,
): Promise<SkillPlanResult> {
  const { scope, userId, skillId, step, note } = asked;
  if (scope && actor.id === userId) {
    return 'own';
  }
  const key = { organisationId: actor.organisationId, userId, skillId };
  return db.transaction(async (tx) => {
    const [plan] = await tx.select().from(plans).where(ofPlan(key)).for('update');
    const refused = await refusalOf(tx, key, plan, asked);
    if (refused) {
      return refused;
    }
    const saved = await savePlan(tx, key, plan, after(plan, asked, scope === undefined));
    if (!saved) {
      return 'changed';
    }
    await keepEntry(tx, actor, key, { ...saved, step, note });
    return 'saved';
  });
}
