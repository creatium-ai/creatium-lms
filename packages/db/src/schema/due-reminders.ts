import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgTable,
  timestamp,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

// Same limits as in @open-lms/contracts; a test in the API keeps them equal.
export const MAX_REMINDER_DAY = 60;
export const MAX_REMINDERS = 3;

/** A few whole days, each once. They are kept in order, so that a check can see a double. */
const fewDays = (days: AnyPgColumn, order: '<' | '>'): SQL => {
  const follows = sql.raw(order);
  return sql`cardinality(${days}) <= ${sql.raw(String(MAX_REMINDERS))}
    and array_position(${days}, null) is null
    and 1 <= all (${days}) and ${sql.raw(String(MAX_REMINDER_DAY))} >= all (${days})
    and (${days}[1] ${follows} ${days}[2]) is not false
    and (${days}[2] ${follows} ${days}[3]) is not false`;
};

/** When a company reminds learners of the due dates of their courses. Without a row: never. */
export const dueReminderSettings = pgTable(
  'due_reminder_settings',
  {
    organisationId: uuid('organisation_id')
      .primaryKey()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull(),
    /** Null if manager emails are off. A weekly reminder must fall on or after this instant. */
    managersSince: timestamp('managers_since', { withTimezone: true }),
    /** The same for the weekly emails about who finished a course. */
    completionsSince: timestamp('completions_since', { withTimezone: true }),
    /** So many days before the due date. The first reminder first. */
    daysBefore: integer('days_before').array().notNull(),
    /** So many days after it, also the first reminder first. */
    daysAfter: integer('days_after').array().notNull(),
    /**
     * Until when it was looked who has to be reminded. The next look begins with this day, so what
     * was due earlier is never told of. Turning the reminders on sets it.
     */
    lookedAt: timestamp('looked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('due_reminder_settings_days_before', fewDays(t.daysBefore, '>')),
    check('due_reminder_settings_days_after', fewDays(t.daysAfter, '<')),
    check(
      'due_reminder_settings_some_day',
      sql`cardinality(${t.daysBefore}) + cardinality(${t.daysAfter}) > 0`,
    ),
  ],
);
