import { foreignKey, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

/**
 * What a person may turn off for themselves, and the way it reaches them. Only these: what warns of
 * a change to a sign-in, and the codes and invites that let somebody in, always go out.
 */
export const NOTICES = [
  'course_assigned',
  'course_due',
  'team_late',
  'team_finished',
  'message',
  'community',
] as const;
export const NOTICE_CHANNELS = ['email', 'phone', 'inbox'] as const;

/** A row for each notice a person turned off. Without one they get what their company sends. */
export const mutedNotices = pgTable(
  'muted_notices',
  {
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    notice: text('notice', { enum: NOTICES }).notNull(),
    channel: text('channel', { enum: NOTICE_CHANNELS }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({
      name: 'muted_notices_pk',
      columns: [t.organisationId, t.userId, t.notice, t.channel],
    }),
    foreignKey({
      name: 'muted_notices_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
  ],
);
