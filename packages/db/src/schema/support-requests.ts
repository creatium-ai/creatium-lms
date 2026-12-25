import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

export const SUPPORT_REQUEST_STATUSES = ['open', 'answered'] as const;

const moment = (name: string) => timestamp(name, { withTimezone: true });

/** Questions a company's admins sent to the install's help address. */
export const supportRequests = pgTable(
  'support_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** Empty once the person is deleted: the question stays with the company. */
    askedBy: uuid('asked_by').references(() => users.id, { onDelete: 'set null' }),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    /** Nothing sets `answered` yet, so no screen shows this. Whatever first sets it may show it. */
    status: text('status', { enum: SUPPORT_REQUEST_STATUSES }).notNull().default('open'),
    /** Empty until the mail server took the email, and for good if it refused it. */
    emailedAt: moment('emailed_at'),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('support_requests_org_created').on(t.organisationId, t.createdAt, t.id),
    index('support_requests_asked_by').on(t.askedBy),
    check('support_requests_status_known', sql`${t.status} in ('open', 'answered')`),
  ],
);
