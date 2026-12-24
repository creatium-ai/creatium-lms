import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './people.js';

/** One outgoing mail server for the installation, used when the environment supplies none. */
export const mailSettings = pgTable(
  'mail_settings',
  {
    id: integer('id').primaryKey().default(1),
    host: text('host').notNull(),
    port: integer('port').notNull(),
    secure: boolean('secure').notNull(),
    username: text('username').notNull(),
    /** Both null for a relay that does not require authentication. */
    sealedPassword: text('sealed_password'),
    sealedWith: text('sealed_with'),
    fromName: text('from_name').notNull(),
    fromAddress: text('from_address').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('mail_settings_singleton', sql`${t.id} = 1`),
    check('mail_settings_port', sql`${t.port} between 1 and 65535`),
    check(
      'mail_settings_login',
      sql`(${t.username} = '') = (${t.sealedPassword} is null)
        and (${t.sealedPassword} is null) = (${t.sealedWith} is null)`,
    ),
  ],
);

/** Only attempts within the rolling window are needed to limit test messages. */
export const mailTestAttempts = pgTable(
  'mail_test_attempts',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    attemptedAt: timestamp('attempted_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    index('mail_test_attempts_user').on(t.userId),
    index('mail_test_attempts_expiry').on(t.attemptedAt),
  ],
);
