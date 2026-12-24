import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

/**
 * Whose sign-in service each one is, by its alias on the sign-in server. Whoever runs a service
 * can sign in as any of its people, so it may open its own organisation and no other. Only the
 * operator writes here, with the company command.
 */
export const signInServices = pgTable(
  'sign_in_services',
  {
    alias: text('alias').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** When all of its accounts were last put in `vouched_accounts`, seen here or not. */
    accountsKeptAt: timestamp('accounts_kept_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sign_in_services_organisation').on(t.organisationId)],
);
