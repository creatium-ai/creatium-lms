import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { categoryRules } from './category-rules.js';
import { courses } from './courses.js';
import { groups } from './groups.js';
import { MAX_DUE_DAYS } from './learning-path-assignments.js';
import { orgUnits } from './org-units.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

export const ENROLMENT_RULE_KINDS = ['group', 'unit', 'organisation', 'course'] as const;

const targetChecks = (
  t: Record<
    'kind' | 'courseId' | 'groupId' | 'orgUnitId' | 'includeDescendants' | 'afterCourseId',
    AnyPgColumn
  >,
) => [
  check(
    'enrolment_rules_kind_known',
    sql`${t.kind} in ('group', 'unit', 'organisation', 'course')`,
  ),
  check(
    'enrolment_rules_target_fits_kind',
    sql`(${t.kind} = 'group') = (${t.groupId} is not null)
      and (${t.kind} = 'unit') = (${t.orgUnitId} is not null)
      and (${t.kind} = 'course') = (${t.afterCourseId} is not null)`,
  ),
  check('enrolment_rules_not_after_itself', sql`${t.afterCourseId} <> ${t.courseId}`),
  check(
    'enrolment_rules_descendants_only_of_unit',
    sql`${t.kind} = 'unit' or not ${t.includeDescendants}`,
  ),
];

const dueChecks = (t: Record<'dueAt' | 'dueDays', AnyPgColumn>) => [
  check('enrolment_rules_one_due_kind', sql`${t.dueAt} is null or ${t.dueDays} is null`),
  check(
    'enrolment_rules_due_days_range',
    sql`${t.dueDays} between 1 and ${sql.raw(String(MAX_DUE_DAYS))}`,
  ),
];

const ruleIndexes = (
  t: Record<
    | 'id'
    | 'organisationId'
    | 'courseId'
    | 'kind'
    | 'groupId'
    | 'orgUnitId'
    | 'includeDescendants'
    | 'afterCourseId'
    | 'onEnrolled'
    | 'categoryRuleId'
    | 'createdAt',
    AnyPgColumn
  >,
) => [
  // With and without the units below are two rules, so one can be added before the other goes.
  unique('enrolment_rules_one_per_target')
    .on(
      t.courseId,
      t.kind,
      t.groupId,
      t.orgUnitId,
      t.includeDescendants,
      t.afterCourseId,
      t.onEnrolled,
      t.categoryRuleId,
    )
    .nullsNotDistinct(),
  index('enrolment_rules_course_created').on(t.courseId, t.createdAt, t.id),
  index('enrolment_rules_group').on(t.groupId),
  index('enrolment_rules_org_unit').on(t.orgUnitId),
  index('enrolment_rules_after_course')
    .on(t.afterCourseId)
    .where(sql`${t.afterCourseId} is not null`),
  index('enrolment_rules_category_rule')
    .on(t.categoryRuleId)
    .where(sql`${t.categoryRuleId} is not null`),
  index('enrolment_rules_org_kind').on(t.organisationId, t.kind),
];

/** Who a rule covers is never stored: triggers read it from the membership tables each time. */
export const enrolmentRules = pgTable(
  'enrolment_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').notNull(),
    kind: text('kind', { enum: ENROLMENT_RULE_KINDS }).notNull(),
    groupId: uuid('group_id'),
    orgUnitId: uuid('org_unit_id'),
    /** For a course rule: whoever finishes this course gets the one of the rule. */
    afterCourseId: uuid('after_course_id'),
    /** For a course rule: whoever is enrolled in that course has this one, for as long as they are. */
    onEnrolled: boolean('on_enrolled').notNull().default(false),
    /** The rule of a category that gives this course. It was not made for the course by hand. */
    categoryRuleId: uuid('category_rule_id'),
    /** For a unit rule: also the people of every unit below it. */
    includeDescendants: boolean('include_descendants').notNull().default(false),
    /** A fixed due date, the same for everyone. */
    dueAt: timestamp('due_at', { withTimezone: true }),
    /** Or this many days of 24 hours after the due date began to count for each person. */
    dueDays: integer('due_days'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A course can only be deleted while nobody was ever enrolled, so its rules enrol no one.
    foreignKey({
      name: 'enrolment_rules_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    // No cascade: a group can be deleted with people in it, and they would lose the course unseen.
    foreignKey({
      name: 'enrolment_rules_group_organisation_fk',
      columns: [t.groupId, t.organisationId],
      foreignColumns: [groups.id, groups.organisationId],
    }),
    foreignKey({
      name: 'enrolment_rules_unit_organisation_fk',
      columns: [t.orgUnitId, t.organisationId],
      foreignColumns: [orgUnits.id, orgUnits.organisationId],
    }).onDelete('cascade'),
    // Gone with a course that nobody was ever enrolled in, so nobody has finished it.
    foreignKey({
      name: 'enrolment_rules_after_course_organisation_fk',
      columns: [t.afterCourseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'enrolment_rules_category_rule_organisation_fk',
      columns: [t.categoryRuleId, t.organisationId],
      foreignColumns: [categoryRules.id, categoryRules.organisationId],
    }).onDelete('cascade'),
    ...ruleIndexes(t),
    check(
      'enrolment_rules_enrolled_only_in_course',
      sql`${t.kind} = 'course' or not ${t.onEnrolled}`,
    ),
    ...targetChecks(t),
    ...dueChecks(t),
  ],
);

/**
 * Since when the due date of a rule counts for each person the rule covers: days count from
 * `since`, and a fixed date counts if it is after `since`. Kept by triggers, and only for rules
 * that have a due date.
 */
export const enrolmentRuleCoverage = pgTable(
  'enrolment_rule_coverage',
  {
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => enrolmentRules.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    since: timestamp('since', { withTimezone: true }).notNull(),
    /** Set once the person has left what the rule is for, or the rule has no due date any more. */
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: 'enrolment_rule_coverage_pk', columns: [t.ruleId, t.userId] }),
    foreignKey({
      name: 'enrolment_rule_coverage_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    index('enrolment_rule_coverage_user').on(t.userId),
  ],
);

/** One row per organisation, written first by every apply, so that they run one after the other. */
export const enrolmentRuleVersions = pgTable('enrolment_rule_versions', {
  organisationId: uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: 'cascade' }),
  version: bigint('version', { mode: 'number' }).notNull(),
});
