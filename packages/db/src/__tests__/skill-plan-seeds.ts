import { skillPlanEntries, skillPlans } from '../schema.js';
import { type TestDb } from './test-db.js';

interface Given {
  organisationId: string;
  userId: string;
  skillId: string;
  /** Who reviews the person, and named the target. */
  reviewer: string;
}

/** A plan with one entry: the reviewer named level 4. */
export async function seedSkillPlan(db: TestDb, { reviewer, ...place }: Given): Promise<void> {
  await db.insert(skillPlans).values({ ...place, targetLevel: 4, offeredByLearner: false });
  await db.insert(skillPlanEntries).values({
    ...place,
    number: 1,
    step: 'target',
    byLearner: false,
    byId: reviewer,
    targetLevel: 4,
    note: 'Ready for larger deals',
  });
}
