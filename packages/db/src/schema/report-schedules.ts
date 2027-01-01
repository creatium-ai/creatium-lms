import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './people.js';
import { savedReports } from './saved-reports.js';

const at = (name: string) => timestamp(name, { withTimezone: true }).notNull();

/**
 * That somebody gets a saved report by email. Everyone asks for themselves only. What they may see
 * is not here: it is looked up anew each time one is sent.
 */
export const reportSchedules = pgTable(
  'report_schedules',
  {
    reportId: uuid('report_id').notNull(),
    userId: uuid('user_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    every: text('every').notNull(),
    /** The sign-in that turned it on gave the roles that need a one-time code, after that code. */
    codeRoles: boolean('code_roles').notNull().default(false),
    /** When the next one goes to the mail queue: a Monday, or the first of a month, in UTC. */
    nextAt: at('next_at'),
    createdAt: at('created_at').defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'report_schedules_pk', columns: [t.reportId, t.userId] }),
    index('report_schedules_person').on(t.userId, t.organisationId),
    index('report_schedules_next').on(t.nextAt),
    foreignKey({
      name: 'report_schedules_report',
      columns: [t.reportId, t.organisationId],
      foreignColumns: [savedReports.id, savedReports.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'report_schedules_user',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check('report_schedules_every', sql`${t.every} in ('week', 'month')`),
  ],
);
