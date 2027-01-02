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
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

/**
 * A progress report somebody made: whom it is about and its columns, never what it says. That is
 * read anew for whoever opens it.
 */
export const savedReports = pgTable(
  'saved_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    ownerId: uuid('owner_id').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull(),
    /**
     * No foreign keys on these three. Once the team is gone the report has nobody in it, and must
     * never turn into one about everyone.
     */
    unitId: uuid('unit_id'),
    groupId: uuid('group_id'),
    courseId: uuid('course_id'),
    fields: text('fields').array().notNull(),
    shared: boolean('shared').notNull().default(false),
    /** One more after each change: a save from an older one is refused. */
    revision: integer('revision').notNull().default(0),
    createdAt: at('created_at'),
    updatedAt: at('updated_at').$onUpdate(() => new Date()),
  },
  (t) => [
    unique('saved_reports_company').on(t.id, t.organisationId),
    index('saved_reports_owner').on(t.ownerId, t.organisationId),
    index('saved_reports_shared')
      .on(t.organisationId)
      .where(sql`${t.shared}`),
    foreignKey({
      name: 'saved_reports_owner_organisation_fk',
      columns: [t.ownerId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check('saved_reports_name', sql`char_length(${t.name}) between 1 and 120`),
    check(
      'saved_reports_status',
      sql`${t.status} in ('all', 'finished', 'late', 'not_finished', 'not_started')`,
    ),
    check('saved_reports_team_or_group', sql`num_nonnulls(${t.unitId}, ${t.groupId}) <= 1`),
    check('saved_reports_fields', sql`cardinality(${t.fields}) between 1 and 20`),
  ],
);
