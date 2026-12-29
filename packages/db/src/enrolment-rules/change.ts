import { and, eq } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { createOnce } from '../create-once.js';
import { dueColumns, dueOf, sameDue } from '../learning-paths/assignment-read.js';
import { duePassed } from '../learning-paths/assignments.js';
import { type DueValues } from '../learning-paths/types.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { circleOf, type Circle } from './circle.js';
import { lockRules } from './due.js';
import { columnsOf, existingRule } from './existing.js';
import { findEnrolmentRule } from './read.js';
import { missingOf, type Missing } from './target.js';
import { type RuleOfCourse, type RuleRecord } from './types.js';

const { enrolmentRules } = schema;

/** A rule asked for. Without `due`, one that is there already answers whatever its due date is. */
export type NewRule = RuleOfCourse & { due?: DueValues };

/** `differs`: the target has the course already, with another due date. */
export type RuleCreateResult =
  | { status: 'created' | 'exists'; rule: RuleRecord }
  | { status: Missing | 'differs' | 'due_passed' }
  | Circle;

const GONE: Record<string, Missing> = {
  enrolment_rules_course_organisation_fk: 'course_not_found',
  enrolment_rules_group_organisation_fk: 'target_not_found',
  enrolment_rules_unit_organisation_fk: 'target_not_found',
  enrolment_rules_after_course_organisation_fk: 'target_not_found',
};

async function answerExisting(
  tx: Transaction,
  { due, ...rule }: NewRule,
): Promise<RuleCreateResult | undefined> {
  const found = await existingRule(tx, rule);
  if (!found) {
    return undefined;
  }
  return due === undefined || sameDue(found.due, due)
    ? { status: 'exists', rule: found }
    : { status: 'differs' };
}

async function insertRule(tx: Transaction, actor: AuditActor, rule: NewRule) {
  const { organisationId, courseId, target, due = { kind: 'none' } } = rule;
  const [made] = await tx
    .insert(enrolmentRules)
    .values({ organisationId, courseId, ...columnsOf(target), ...dueColumns(due) })
    .onConflictDoNothing()
    .returning({ id: enrolmentRules.id });
  if (!made) {
    return undefined;
  }
  const dated = due.kind === 'none' ? {} : { due: due.kind };
  const after = target.kind === 'course' ? { afterCourseId: target.afterCourseId } : {};
  const details = { ruleId: made.id, kind: target.kind, ...after, ...dated };
  await recordAudit(tx, actor, { action: 'enrolment_rule.created', targetId: courseId, details });
  return findEnrolmentRule(tx, made.id);
}

// Undefined when the same rule was there at the insert and deleted before it could be read.
function saveOnce(
  db: Database,
  actor: AuditActor,
  rule: NewRule,
): Promise<RuleCreateResult | undefined> {
  return db.transaction(async (tx) => {
    // Before the look at the course: deleting one takes its rules away under the same lock.
    await lockRules(tx, rule.organisationId);
    const missing = await missingOf(tx, rule);
    if (missing) {
      return { status: missing };
    }
    const circle = await circleOf(tx, rule);
    if (circle) {
      return circle;
    }
    if (rule.due && (await duePassed(tx, rule.due))) {
      // Asking again answers the same, also once its due date has passed.
      return (await answerExisting(tx, rule)) ?? { status: 'due_passed' };
    }
    // Insert first: it waits for a delete of the same rule that is under way.
    const made = await insertRule(tx, actor, rule);
    return made ? { status: 'created', rule: made } : answerExisting(tx, rule);
  });
}

/**
 * Saves the rule, and in the same transaction enrols everyone it covers: the insert fires the
 * apply. Asking for a rule that is there already answers that rule and changes nothing.
 */
export function createEnrolmentRule(
  db: Database,
  actor: AuditActor,
  wanted: Omit<NewRule, 'organisationId'>,
): Promise<RuleCreateResult> {
  const rule = { ...wanted, organisationId: actor.organisationId };
  return createOnce(() => saveOnce(db, actor, rule), GONE);
}

export interface RuleToDelete {
  courseId: string;
  ruleId: string;
  dueWas?: DueValues;
}

/** Deletes the rule; the delete fires the apply that takes the course from those nothing else covers. */
export function deleteEnrolmentRule(
  db: Database,
  actor: AuditActor,
  { courseId, ruleId, dueWas }: RuleToDelete,
): Promise<'deleted' | 'not_found' | 'due_moved'> {
  return db.transaction(async (tx) => {
    await lockRules(tx, actor.organisationId);
    const where = and(
      eq(enrolmentRules.id, ruleId),
      eq(enrolmentRules.courseId, courseId),
      eq(enrolmentRules.organisationId, actor.organisationId),
    );
    if (dueWas !== undefined) {
      const [rule] = await tx.select().from(enrolmentRules).where(where).for('update');
      if (!rule || !sameDue(dueOf(rule), dueWas)) {
        return rule ? 'due_moved' : 'not_found';
      }
    }
    const [gone] = await tx.delete(enrolmentRules).where(where).returning({
      id: enrolmentRules.id,
      kind: enrolmentRules.kind,
      after: enrolmentRules.afterCourseId,
    });
    if (!gone) {
      return 'not_found';
    }
    const after = gone.after === null ? {} : { afterCourseId: gone.after };
    const details = { ruleId: gone.id, kind: gone.kind, ...after };
    await recordAudit(tx, actor, { action: 'enrolment_rule.deleted', targetId: courseId, details });
    return 'deleted';
  });
}
