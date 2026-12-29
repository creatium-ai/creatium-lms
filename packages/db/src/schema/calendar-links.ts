import { sql } from 'drizzle-orm';
import { check, foreignKey, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

/**
 * The address a person gave their calendar app. It opens without a sign-in, so it is a key: only
 * its digest is kept, and a person has one at a time.
 */
export const calendarLinks = pgTable(
  'calendar_links',
  {
    userId: uuid('user_id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** SHA-256 of the key, in hex. */
    keyHash: text('key_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'calendar_links_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check('calendar_links_key_is_a_hash', sql`${t.keyHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
