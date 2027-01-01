import { and, desc, eq, isNotNull, notExists, or, sql, type SQL } from 'drizzle-orm';
import { covers } from '../courses/person-in-scope.js';
import {
  learnerProfiles as profiles,
  learnerSkillLevels as levels,
  roleSkillTargets as goals,
  skillPlanEntries as entries,
  skillPlans as plans,
  skills,
  users,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';

/** One person and one skill. */
export interface PlanKey {
  organisationId: string;
  userId: string;
  skillId: string;
}

type Plan = typeof plans.$inferSelect;
type Entry = typeof entries.$inferSelect;
export type SkillPlanRow = Pick<Plan, 'targetLevel' | 'state' | 'offeredByLearner' | 'revision'> & {
  skill: { id: string; name: string };
  level: number | null;
};

export interface SkillPlanFound extends SkillPlanRow {
  entries: (Pick<
    Entry,
    'number' | 'step' | 'byLearner' | 'targetLevel' | 'level' | 'courses' | 'note' | 'createdAt'
  > & { name: string | null })[];
  more: boolean;
}

const byName = [sql`lower(${skills.name})`, skills.id] as const;
const skill = { id: skills.id, name: skills.name };

const plansOf = (db: Database, organisationId: string, userId: string, where?: SQL) =>
  db
    .select({
      skill,
      targetLevel: plans.targetLevel,
      state: plans.state,
      offeredByLearner: plans.offeredByLearner,
      revision: plans.revision,
      level: levels.level,
    })
    .from(plans)
    .innerJoin(
      skills,
      and(eq(skills.id, plans.skillId), eq(skills.organisationId, plans.organisationId)),
    )
    .leftJoin(
      levels,
      and(
        eq(levels.skillId, plans.skillId),
        eq(levels.userId, plans.userId),
        eq(levels.organisationId, plans.organisationId),
      ),
    )
    .where(and(eq(plans.organisationId, organisationId), eq(plans.userId, userId), where));

/** The plan for one skill with the newest of its history. Undefined when there is none. */
export async function readSkillPlan(
  db: Database,
  { organisationId, userId, skillId }: PlanKey,
  limit: number,
): Promise<SkillPlanFound | undefined> {
  const [plan] = await plansOf(db, organisationId, userId, eq(plans.skillId, skillId));
  if (!plan) {
    return undefined;
  }
  const rows = await db
    .select({
      number: entries.number,
      step: entries.step,
      byLearner: entries.byLearner,
      name: users.displayName,
      targetLevel: entries.targetLevel,
      level: entries.level,
      courses: entries.courses,
      note: entries.note,
      createdAt: entries.createdAt,
    })
    .from(entries)
    .leftJoin(
      users,
      and(eq(users.id, entries.byId), eq(users.organisationId, entries.organisationId)),
    )
    .where(
      and(
        eq(entries.organisationId, organisationId),
        eq(entries.userId, userId),
        eq(entries.skillId, skillId),
      ),
    )
    .orderBy(desc(entries.number))
    .limit(limit + 1);
  return { ...plan, entries: rows.slice(0, limit), more: rows.length > limit };
}

/** The same for a reader of other people. Null for a person the scope does not cover. */
export async function readSkillPlanOf(
  db: Database,
  scope: UnitScope,
  { userId, skillId }: Omit<PlanKey, 'organisationId'>,
  limit: number,
): Promise<SkillPlanFound | undefined | null> {
  const { organisationId } = scope;
  return (await covers(db, scope, userId))
    ? readSkillPlan(db, { organisationId, userId, skillId }, limit)
    : null;
}

/** The skills a person was scored in, or that their job asks for. */
const skillsOfPerson = (
  db: Database,
  { organisationId, userId }: Omit<PlanKey, 'skillId'>,
  where?: SQL,
) =>
  db
    .select(skill)
    .from(skills)
    .leftJoin(
      levels,
      and(
        eq(levels.skillId, skills.id),
        eq(levels.organisationId, organisationId),
        eq(levels.userId, userId),
      ),
    )
    .leftJoin(
      profiles,
      and(eq(profiles.userId, userId), eq(profiles.organisationId, organisationId)),
    )
    .leftJoin(
      goals,
      and(
        eq(goals.skillId, skills.id),
        eq(goals.jobRoleId, profiles.jobRoleId),
        eq(goals.organisationId, organisationId),
      ),
    )
    .where(
      and(
        eq(skills.organisationId, organisationId),
        or(isNotNull(levels.level), isNotNull(goals.targetLevel)),
        where,
      ),
    );

/** Whether the skill is on the person's page, so that they can find a plan for it. */
export async function hasSkill(db: Database, { skillId, ...person }: PlanKey): Promise<boolean> {
  return (await skillsOfPerson(db, person, eq(skills.id, skillId))).length > 0;
}

export interface PersonSkillPlansFound {
  plans: SkillPlanRow[];
  skills: { id: string; name: string }[];
  canChange: boolean;
}

/**
 * The plans of a person, and their skills without one. Undefined for one the scope does not cover.
 * `changes` is whose plans the reader may change, which can be fewer people than they read about.
 */
export async function listSkillPlans(
  db: Database,
  scope: UnitScope,
  userId: string,
  limit: number,
  changes?: UnitScope,
): Promise<PersonSkillPlansFound | undefined> {
  const { organisationId } = scope;
  if (!(await covers(db, scope, userId))) {
    return undefined;
  }
  const planned = db
    .select({ id: plans.skillId })
    .from(plans)
    .where(
      and(
        eq(plans.skillId, skills.id),
        eq(plans.userId, userId),
        eq(plans.organisationId, organisationId),
      ),
    );
  const [found, open, canChange] = await Promise.all([
    plansOf(db, organisationId, userId)
      .orderBy(...byName)
      .limit(limit),
    skillsOfPerson(db, { organisationId, userId }, notExists(planned))
      .orderBy(...byName)
      .limit(limit),
    changes ? covers(db, changes, userId) : false,
  ]);
  return { plans: found, skills: open, canChange };
}
