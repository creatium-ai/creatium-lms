import { sql } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { coveredBy } from '../enrolment-rules/dry-run.js';
import { targetExists } from '../enrolment-rules/target.js';
import { type Database } from '../sign-in.js';
import { existingCategoryRule, shownCategory } from './change.js';
import { type CategoryRuleRecord, type RuleOfCategory } from './types.js';

export type CategoryRuleCount =
  | {
      status: 'counted';
      courses: number;
      people: number;
      assigned?: Pick<CategoryRuleRecord, 'due'>;
    }
  | { status: 'category_not_found' | 'target_not_found' };

/** How many courses the rule would give now, and to how many people. Writes and locks nothing. */
export async function countCategoryRule(
  db: Database,
  organisationId: string,
  rule: RuleOfCategory,
): Promise<CategoryRuleCount> {
  if ((await shownCategory(db, organisationId, rule.category)) === null) {
    return { status: 'category_not_found' };
  }
  if (!(await targetExists(db, organisationId, rule.target))) {
    return { status: 'target_not_found' };
  }
  const [counted] = await rowsOf<{ courses: number; people: number }>(
    db,
    sql`select
      (select count(*)::int from courses c where c.organisation_id = ${organisationId}
        and c.published and c.deleted_at is null
        and lower(c.category) = lower(${rule.category})) as courses,
      (select count(*)::int from users u where u.organisation_id = ${organisationId}
        and u.status <> 'deactivated'
        and u.id in (${coveredBy({ organisationId, target: rule.target })})) as people`,
  );
  const there = await existingCategoryRule(db, organisationId, rule);
  return { status: 'counted', ...counted, ...(there && { assigned: { due: there.due } }) };
}
