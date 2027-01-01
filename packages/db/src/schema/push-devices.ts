import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true });
const cascade = 'cascade';

/** The phones that get an alert when something new is in the bell. */
export const pushDevices = pgTable(
  'push_devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: cascade }),
    userId: uuid('user_id').notNull(),
    token: text('token').notNull(),
    keyHash: text('key_hash').notNull(),
    platform: text('platform', { enum: ['android', 'ios'] }).notNull(),
    timeZone: text('time_zone').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    seenAt: at('seen_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'push_devices_user_company_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    check('push_devices_platform', sql`${t.platform} in ('android', 'ios')`),
    check('push_devices_token_length', sql`length(${t.token}) between 1 and 4096`),
    // A 4096 byte token can exceed the size of a Postgres index entry.
    uniqueIndex('push_devices_token').on(sql`md5(${t.token})`),
    index('push_devices_owner').on(t.organisationId, t.userId, t.seenAt),
  ],
);
