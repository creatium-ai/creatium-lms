import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanColumns } from './clean.js';
import { SKILL } from './learning-tables.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

/** What a person and who reviews them agreed to reach, and how that came about. */
export const SKILL_PLAN_TABLES: readonly GivenTable[] = [
  {
    table: schema.skillPlans,
    time: schema.skillPlans.updatedAt,
    file: 'learning',
    as: 'skill_plans',
    why: 'the levels they want to reach',
    gives: columns('target_level state created_at updated_at'),
    leaves: [...PLACE, 'skill_id', 'offered_by_learner', 'revision'],
    reads: SKILL,
    whose: own,
  },
  {
    table: schema.skillPlanEntries,
    time: schema.skillPlanEntries.createdAt,
    file: 'learning',
    as: 'skill_plan_history',
    why: 'what was said and agreed about those levels',
    gives: columns('step target_level level courses note created_at'),
    leaves: [...PLACE, 'skill_id', 'number', 'by_learner', 'by_id'],
    reads: {
      ...SKILL,
      by: sql`case when by_learner then 'the person' else 'a reviewer' end`,
    },
    whose: own,
    clean: cleanColumns('note', 'courses'),
  },
];
