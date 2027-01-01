import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './people.js';
import { skills } from './skills.js';

export const SKILL_PLAN_STATES = ['offered', 'agreed', 'ended'] as const;
export const SKILL_PLAN_STEPS = ['target', 'agree', 'note', 'end'] as const;

const at = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();
const whose = () => ({
  userId: uuid('user_id').notNull(),
  skillId: uuid('skill_id').notNull(),
  organisationId: uuid('organisation_id').notNull(),
});

/**
 * The level a person and who reviews them want to reach in one skill, as it is now. Nothing reads
 * it to set a level: only scores do that.
 */
export const skillPlans = pgTable(
  'skill_plans',
  {
    ...whose(),
    targetLevel: smallint('target_level').notNull(),
    state: text('state', { enum: SKILL_PLAN_STATES }).notNull().default('offered'),
    /** Who named the target. The other side is the one that agrees. */
    offeredByLearner: boolean('offered_by_learner').notNull(),
    /** The number of its newest entry: a step from an older one is refused. */
    revision: integer('revision').notNull().default(1),
    createdAt: at('created_at'),
    updatedAt: at('updated_at').$onUpdate(() => new Date()),
  },
  (t) => [
    primaryKey({ name: 'skill_plans_pk', columns: [t.userId, t.skillId] }),
    // Target for the key that ties an entry to a plan of its own company.
    unique('skill_plans_company').on(t.userId, t.skillId, t.organisationId),
    index('skill_plans_skill').on(t.skillId),
    foreignKey({
      name: 'skill_plans_person',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'skill_plans_skill_company',
      columns: [t.skillId, t.organisationId],
      foreignColumns: [skills.id, skills.organisationId],
    }).onDelete('cascade'),
    check('skill_plans_target_level', sql`${t.targetLevel} between 1 and 5`),
    check('skill_plans_state', sql`${t.state} in ('offered', 'agreed', 'ended')`),
  ],
);

/** Every step in a plan, in order. A trigger refuses to change one. */
export const skillPlanEntries = pgTable(
  'skill_plan_entries',
  {
    ...whose(),
    number: integer('number').notNull(),
    step: text('step', { enum: SKILL_PLAN_STEPS }).notNull(),
    byLearner: boolean('by_learner').notNull(),
    /** No key to the person: the entry stays as it was when they are deleted. */
    byId: uuid('by_id'),
    targetLevel: smallint('target_level').notNull(),
    /** The level on that day. Empty while the skill was not measured. */
    level: smallint('level'),
    /** The titles of the courses finished for the skill by then, whatever happens to them later. */
    courses: text('courses').array().notNull().default([]),
    note: text('note'),
    createdAt: at('created_at'),
  },
  (t) => [
    primaryKey({ name: 'skill_plan_entries_pk', columns: [t.userId, t.skillId, t.number] }),
    foreignKey({
      name: 'skill_plan_entries_plan',
      columns: [t.userId, t.skillId, t.organisationId],
      foreignColumns: [skillPlans.userId, skillPlans.skillId, skillPlans.organisationId],
    }).onDelete('cascade'),
    check('skill_plan_entries_from_one', sql`${t.number} > 0`),
    check('skill_plan_entries_step', sql`${t.step} in ('target', 'agree', 'note', 'end')`),
    check('skill_plan_entries_target_level', sql`${t.targetLevel} between 1 and 5`),
    check('skill_plan_entries_level', sql`${t.level} between 1 and 5`),
    check('skill_plan_entries_note', sql`char_length(${t.note}) between 1 and 1000`),
  ],
);
