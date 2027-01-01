import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { groups } from './groups.js';
import { MAX_DUE_DAYS } from './learning-path-assignments.js';
import { orgUnits } from './org-units.js';
import { organisations } from './organisations.js';

export const CATEGORY_RULE_KINDS = ['group', 'unit', 'organisation'] as const;

/**
 * Who gets every published course of a category. Each of those courses has an enrolment rule of its
 * own for it, which triggers make when a course is published in the category or moves into it, and
 * take away when it moves out.
 */
export const categoryRules = pgTable(
  'category_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** As the courses have it. Letter case does not tell two apart. */
    category: text('category').notNull(),
    kind: text('kind', { enum: CATEGORY_RULE_KINDS }).notNull(),
    groupId: uuid('group_id'),
    orgUnitId: uuid('org_unit_id'),
    includeDescendants: boolean('include_descendants').notNull().default(false),
    dueAt: timestamp('due_at', { withTimezone: true }),
    dueDays: integer('due_days'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('category_rules_id_organisation_id_unique').on(t.id, t.organisationId),
    // No cascade, as in "enrolment_rules": a group in use is not deleted.
    foreignKey({
      name: 'category_rules_group_organisation_fk',
      columns: [t.groupId, t.organisationId],
      foreignColumns: [groups.id, groups.organisationId],
    }),
    foreignKey({
      name: 'category_rules_unit_organisation_fk',
      columns: [t.orgUnitId, t.organisationId],
      foreignColumns: [orgUnits.id, orgUnits.organisationId],
    }).onDelete('cascade'),
    // One of the three ids is always there, so a rule for everyone is found as well.
    uniqueIndex('category_rules_one_per_target').on(
      t.organisationId,
      sql`lower(${t.category})`,
      t.kind,
      sql`coalesce(${t.groupId}, ${t.orgUnitId}, ${t.organisationId})`,
      t.includeDescendants,
    ),
    index('category_rules_group').on(t.groupId),
    index('category_rules_org_unit').on(t.orgUnitId),
    check('category_rules_category_length', sql`char_length(${t.category}) between 1 and 60`),
    check(
      'category_rules_target_fits_kind',
      sql`${t.kind} in ('group', 'unit', 'organisation')
        and (${t.kind} = 'group') = (${t.groupId} is not null)
        and (${t.kind} = 'unit') = (${t.orgUnitId} is not null)
        and (${t.kind} = 'unit' or not ${t.includeDescendants})`,
    ),
    check('category_rules_one_due_kind', sql`${t.dueAt} is null or ${t.dueDays} is null`),
    check(
      'category_rules_due_days_range',
      sql`${t.dueDays} between 1 and ${sql.raw(String(MAX_DUE_DAYS))}`,
    ),
  ],
);
