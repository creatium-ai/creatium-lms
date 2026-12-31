import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

/** One organisation's key at Creatium. Removing the key deletes the row. */
export const creatiumKeys = pgTable(
  'creatium_keys',
  {
    organisationId: uuid('organisation_id')
      .primaryKey()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** The key, encrypted by the API. The database never holds what opens it. */
    sealedKey: text('sealed_key').notNull(),
    /** Which install key sealed it, so that key can be changed. */
    sealedWith: text('sealed_with').notNull(),
    lastFour: text('last_four').notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
    changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [check('creatium_keys_last_four', sql`length(${t.lastFour}) = 4`)],
);
