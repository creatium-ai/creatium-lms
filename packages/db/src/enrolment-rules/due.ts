import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { dueColumns } from '../learning-paths/assignment-read.js';
import { duePassed } from '../learning-paths/assignments.js';
import { type DueValues } from '../learning-paths/types.js';
import { enrolmentRuleCoverage, enrolmentRules } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findEnrolmentRule } from './read.js';
import { type RuleRecord } from './types.js';

/**
 * Before a rule's row: an apply holds this lock while it waits for the rules it reads, so taking
 * the row first could make each wait for the other.
 */
export const lockRules = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`select enrolment_rules_lock(${organisationId})`);

export type RedateRuleResult =
  { status: 'changed'; rule: RuleRecord } | { status: 'not_found' | 'due_passed' };

export interface RuleDueChange {
  courseId: string;
  ruleId: string;
  due: DueValues;
}

/**
 * Forgets since when a rule covers its people when its due date really changes, so the apply that
 * follows starts all of them now. Kept starts would make a whole group overdue at once.
 */
const startAgain = (
  tx: Transaction,
  organisationId: string,
  { courseId, ruleId, due }: RuleDueChange,
) => {
  const { dueAt, dueDays } = dueColumns(due);
  const at = dueAt?.toISOString() ?? null;
  return tx.execute(sql`delete from ${enrolmentRuleCoverage} c using ${enrolmentRules} r
    where c.rule_id = ${ruleId} and r.id = c.rule_id and r.course_id = ${courseId}
      and r.organisation_id = ${organisationId}
      and (r.due_at is distinct from ${at}::timestamptz
        or r.due_days is distinct from ${dueDays}::integer)`);
};

/** Another due date, or none, for everyone the rule covers. The update fires the apply. */
export function changeRuleDue(
  db: Database,
  actor: AuditActor,
  change: RuleDueChange,
): Promise<RedateRuleResult> {
  const { courseId, ruleId, due } = change;
  return db.transaction(async (tx) => {
    if (await duePassed(tx, due)) {
      return { status: 'due_passed' };
    }
    await lockRules(tx, actor.organisationId);
    await startAgain(tx, actor.organisationId, change);
    const [updated] = await tx
      .update(enrolmentRules)
      .set(dueColumns(due))
      .where(
        and(
          eq(enrolmentRules.id, ruleId),
          eq(enrolmentRules.courseId, courseId),
          eq(enrolmentRules.organisationId, actor.organisationId),
        ),
      )
      .returning({ id: enrolmentRules.id, kind: enrolmentRules.kind });
    if (!updated) {
      return { status: 'not_found' };
    }
    const details = { ruleId: updated.id, kind: updated.kind, due: due.kind };
    await recordAudit(tx, actor, {
      action: 'enrolment_rule.due_changed',
      targetId: courseId,
      details,
    });
    return { status: 'changed', rule: (await findEnrolmentRule(tx, ruleId)) as RuleRecord };
  });
}
