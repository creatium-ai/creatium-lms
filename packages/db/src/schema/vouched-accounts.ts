import { pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

/**
 * Sign-in accounts that a company's own service or directory could sign in at any time. Whoever
 * ran it may have given such an account a password of theirs, so it counts as that company's for
 * good, also after the service is gone. Only the operator takes a row away, by the company command.
 */
export const vouchedAccounts = pgTable(
  'vouched_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The id of the account on the sign-in server. */
    subject: text('subject').notNull(),
    /** The service by its alias there, or `directory:` and the id of a directory. */
    alias: text('alias').notNull(),
    /** Null when the service had no company. Never cascades: that would set the account free. */
    organisationId: uuid('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('vouched_accounts_once').on(t.subject, t.alias, t.organisationId)],
);
