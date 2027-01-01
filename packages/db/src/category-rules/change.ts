import { and, eq, min, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdAnyCategory } from '../courses/category-lock.js';
import { isNamed } from '../courses/course-list.js';
import { notDeleted } from '../courses/not-deleted.js';
import { createOnce, same } from '../create-once.js';
import { lockRules } from '../enrolment-rules/due.js';
import { columnsOf } from '../enrolment-rules/existing.js';
import { targetExists } from '../enrolment-rules/target.js';
import { dueColumns, sameDue } from '../learning-paths/assignment-read.js';
import { duePassed } from '../learning-paths/assignments.js';
import { type DueValues } from '../learning-paths/types.js';
import { categoryRules, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { applyCategoryRules } from './rename.js';
import { findCategoryRule } from './read.js';
import { type CategoryRuleRecord, type RuleOfCategory } from './types.js';

export type NewCategoryRule = RuleOfCategory & { due?: DueValues };
type Missing = 'category_not_found' | 'target_not_found';

/** `differs`: they have the category already, with another due date. */
export type CategoryRuleCreateResult =
  | { status: 'created' | 'exists'; rule: CategoryRuleRecord }
  | { status: Missing | 'differs' | 'due_passed' };

const GONE: Record<string, Missing> = {
  category_rules_group_organisation_fk: 'target_not_found',
  category_rules_unit_organisation_fk: 'target_not_found',
};

/** As the courses list shows it, or null when no course is filed under it. */
export async function shownCategory(db: Database, organisationId: string, name: string) {
  const [{ shown }] = await db
    .select({ shown: min(courses.category) })
    .from(courses)
    .where(and(eq(courses.organisationId, organisationId), isNamed(name), notDeleted));
  return shown;
}

/** The rule of the category for exactly these people, if there is one. */
export function existingCategoryRule(
  db: Database,
  organisationId: string,
  { category, target }: RuleOfCategory,
) {
  const columns = columnsOf(target);
  return findCategoryRule(
    db,
    and(
      eq(categoryRules.organisationId, organisationId),
      sql`lower(${categoryRules.category}) = lower(${category})`,
      eq(categoryRules.kind, target.kind),
      same(categoryRules.groupId, columns.groupId),
      same(categoryRules.orgUnitId, columns.orgUnitId),
      eq(categoryRules.includeDescendants, columns.includeDescendants),
    ),
  );
}

async function answerExisting(
  tx: Transaction,
  organisationId: string,
  rule: NewCategoryRule,
): Promise<CategoryRuleCreateResult | undefined> {
  const found = await existingCategoryRule(tx, organisationId, rule);
  if (!found) {
    return undefined;
  }
  return rule.due === undefined || sameDue(found.due, rule.due)
    ? { status: 'exists', rule: found }
    : { status: 'differs' };
}

async function insertRule(
  tx: Transaction,
  actor: AuditActor,
  { category, target, due = { kind: 'none' } }: NewCategoryRule,
) {
  const { organisationId } = actor;
  const { groupId, orgUnitId, includeDescendants } = columnsOf(target);
  const who = { kind: target.kind, groupId, orgUnitId, includeDescendants };
  const [made] = await tx
    .insert(categoryRules)
    .values({ organisationId, category, ...who, ...dueColumns(due) })
    .onConflictDoNothing()
    .returning({ id: categoryRules.id });
  if (!made) {
    return undefined;
  }
  await applyCategoryRules(tx, organisationId);
  await recordAudit(tx, actor, {
    action: 'enrolment_rule.category_added',
    targetId: organisationId,
    details: { category, kind: target.kind },
  });
  return findCategoryRule(tx, eq(categoryRules.id, made.id));
}

const saveOnce = (
  db: Database,
  actor: AuditActor,
  asked: NewCategoryRule,
): Promise<CategoryRuleCreateResult | undefined> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    // In this order, as a rename does: it waits for this, or this finds the new name.
    await holdAnyCategory(tx, organisationId);
    await lockRules(tx, organisationId);
    const category = await shownCategory(tx, organisationId, asked.category);
    if (category === null) {
      return { status: 'category_not_found' };
    }
    if (!(await targetExists(tx, organisationId, asked.target))) {
      return { status: 'target_not_found' };
    }
    const rule = { ...asked, category };
    const there = await answerExisting(tx, organisationId, rule);
    if (there) {
      return there;
    }
    if (rule.due && (await duePassed(tx, rule.due))) {
      return { status: 'due_passed' };
    }
    const made = await insertRule(tx, actor, rule);
    return made && { status: 'created', rule: made };
  });

/**
 * Gives every published course of a category to these people, and enrols them in the same
 * transaction. Asking for a rule that is there already answers that rule and changes nothing.
 */
export const createCategoryRule = (
  db: Database,
  actor: AuditActor,
  rule: NewCategoryRule,
): Promise<CategoryRuleCreateResult> => createOnce(() => saveOnce(db, actor, rule), GONE);

/** Its courses lose their rule for it, and people what nothing else gives them. */
export const deleteCategoryRule = (
  db: Database,
  actor: AuditActor,
  id: string,
): Promise<'deleted' | 'not_found'> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    await lockRules(tx, organisationId);
    const [gone] = await tx
      .delete(categoryRules)
      .where(and(eq(categoryRules.id, id), eq(categoryRules.organisationId, organisationId)))
      .returning({ category: categoryRules.category, kind: categoryRules.kind });
    if (!gone) {
      return 'not_found';
    }
    const action = 'enrolment_rule.category_removed';
    await recordAudit(tx, actor, { action, targetId: organisationId, details: gone });
    return 'deleted';
  });
