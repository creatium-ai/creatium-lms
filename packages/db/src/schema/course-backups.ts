import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { organisations } from './organisations.js';

export const BACKUP_INTERVALS = ['weekly', 'monthly'] as const;
/** `making` is also what a server leaves that stopped in the middle. */
export const BACKUP_OUTCOMES = ['making', 'made', 'too_large', 'no_room', 'failed'] as const;

/** A row means that the LMS makes a file of each course of the company by itself. */
export const courseBackupSettings = pgTable(
  'course_backup_settings',
  {
    organisationId: uuid('organisation_id')
      .primaryKey()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    every: text('every', { enum: BACKUP_INTERVALS }).notNull(),
    /** So many automatic files of one course stay. The next one replaces the oldest. */
    keep: integer('keep').notNull(),
    /** Every course gets its turn after this moment, until the next round begins. */
    roundAt: timestamp('round_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('course_backup_settings_every', sql`${t.every} in ('weekly', 'monthly')`),
    check('course_backup_settings_keep', sql`${t.keep} between 1 and 12`),
  ],
);

/**
 * A course file that the LMS made by itself. Nobody else's file is ever here, so replacing the
 * oldest takes nothing that a person saved. It has no learner records: a course file never does.
 */
export const courseBackups = pgTable(
  'course_backups',
  {
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** Not a foreign key: the file stays when its course is deleted for good. */
    courseId: uuid('course_id').notNull(),
    /** What the course was called then. */
    title: text('title').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    byteSize: bigint('byte_size', { mode: 'number' }).notNull().default(0),
    /** SHA-256 of what is in the file. A course that did not change gets no second copy. */
    digest: text('digest'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** Empty while it is being written. */
    readyAt: timestamp('ready_at', { withTimezone: true }),
    /** Since when a newer one replaces it. Its bytes go next, then this row. */
    replacedAt: timestamp('replaced_at', { withTimezone: true }),
  },
  (t) => [
    index('course_backups_list').on(t.organisationId, t.createdAt, t.id),
    index('course_backups_course').on(t.organisationId, t.courseId, t.createdAt),
    // The clean-up removes what is at this place, so it can only be the file's own.
    check(
      'course_backups_storage_key_own',
      sql`${t.storageKey} = 'course-backups/' || ${t.organisationId}::text || '/' || ${t.id}::text`,
    ),
    check('course_backups_byte_size', sql`${t.byteSize} >= 0`),
    check(
      'course_backups_ready_is_known',
      sql`${t.readyAt} is null or (${t.digest} is not null and ${t.byteSize} > 0)`,
    ),
  ],
);

/** When the turn of a course was last, and what came of it. */
export const courseBackupChecks = pgTable(
  'course_backup_checks',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
    outcome: text('outcome', { enum: BACKUP_OUTCOMES }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'course_backup_checks_course_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('course_backup_checks_organisation').on(t.organisationId),
    check(
      'course_backup_checks_outcome',
      sql`${t.outcome} in ('making', 'made', 'too_large', 'no_room', 'failed')`,
    ),
  ],
);
