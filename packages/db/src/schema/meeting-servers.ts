import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

// Same list as MEETING_PROVIDERS in @open-lms/contracts; the API's types keep them equal.
export const MEETING_PROVIDERS = ['bigbluebutton'] as const;

/** One organisation's own meeting server. Removing it deletes the row. */
export const meetingServers = pgTable(
  'meeting_servers',
  {
    organisationId: uuid('organisation_id')
      .primaryKey()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: MEETING_PROVIDERS }).notNull(),
    address: text('address').notNull(),
    /** Its secret, encrypted by the API. The database never holds what opens it. */
    sealedKey: text('sealed_key').notNull(),
    /** Which install key sealed it, so that key can be changed. */
    sealedWith: text('sealed_with').notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
    changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    check('meeting_servers_provider_known', sql`${t.provider} in ('bigbluebutton')`),
    check(
      'meeting_servers_address_https',
      sql`${t.address} ~ '^https://' and char_length(${t.address}) <= 400`,
    ),
  ],
);
