import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { dueColumns } from '../learning-paths/assignment-read.js';
import { duePassed } from '../learning-paths/assignments.js';
import { type DueValues } from '../learning-paths/types.js';
import { enrolmentRules } from '../schema.js';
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

/** Another due date, or none, for everyone the rule covers. The update fires the apply. */
export function changeRuleDue(
  db: Database,
  actor: AuditActor,
  { courseId, ruleId, due }: RuleDueChange,
): Promise<RedateRuleResult> {
  return db.transaction(async (tx) => {
    if (await duePassed(tx, due)) {
      return { status: 'due_passed' };
    }
    await lockRules(tx, actor.organisationId);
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
