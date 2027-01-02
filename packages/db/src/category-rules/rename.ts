import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { categoryRules } from '../schema.js';

interface Renamed {
  from: string;
  to: string;
}

/** Gives the courses of the company the rules of the category each is in now. */
export const applyCategoryRules = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`select enrolment_rules_by_category(${organisationId}, null)`);

/**
 * Before the courses of a category get its new name: its rules go first, so nobody loses a course
 * in between. When two become one, a rule whose people have the other one already stays behind.
 */
export const moveCategoryRules = (tx: Transaction, organisationId: string, { from, to }: Renamed) =>
  tx.execute(sql`update category_rules k set category = ${to}
    where k.organisation_id = ${organisationId} and lower(k.category) = lower(${from})
      and not exists (select 1 from category_rules other
        where other.organisation_id = k.organisation_id and other.id <> k.id
          and lower(other.category) = lower(${to}) and other.kind = k.kind
          and other.group_id is not distinct from k.group_id
          and other.org_unit_id is not distinct from k.org_unit_id
          and other.include_descendants = k.include_descendants)`);

/** After they have it: what stayed behind gives nothing any more, and all courses get all rules. */
export async function settleCategoryRules(
  tx: Transaction,
  actor: AuditActor,
  { from, to }: Renamed,
): Promise<void> {
  const { organisationId } = actor;
  const gone = await tx
    .delete(categoryRules)
    .where(
      and(
        eq(categoryRules.organisationId, organisationId),
        sql`lower(${categoryRules.category}) = lower(${from})`,
        sql`lower(${from}) <> lower(${to})`,
      ),
    )
    .returning({ category: categoryRules.category, kind: categoryRules.kind });
  for (const details of gone) {
    const action = 'enrolment_rule.category_removed';
    await recordAudit(tx, actor, { action, targetId: organisationId, details });
  }
  await applyCategoryRules(tx, organisationId);
}
