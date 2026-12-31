import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

/**
 * `unsure`: the mail server was given the email and never said whether it took it, or the API
 * stopped in the middle. It is not sent again: nobody gets the same email twice.
 */
export const MAIL_QUEUE_STATES = ['waiting', 'sending', 'sent', 'failed', 'unsure'] as const;

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * One row: when a server last looked at the queue. `written_by` is the transaction that wrote the
 * row, as Postgres keeps it with the row (`xmin`). In a database put back from a dump the two
 * differ, because the restore wrote the row.
 *
 * A migration that writes this row, or the whole table, anew looks the same. It has to delete the
 * row, or the emails that wait at that moment are not sent.
 */
export const mailQueueLook = pgTable(
  'mail_queue_look',
  {
    id: integer('id').primaryKey().default(1),
    lookedAt: at('looked_at').notNull(),
    writtenBy: text('written_by').notNull(),
  },
  (t) => [check('mail_queue_look_one_row', sql`${t.id} = 1`)],
);

/**
 * One row, which a server locks while it takes an email: whose turn it is, and whether sending is
 * paused because the mail server cannot be used.
 */
export const mailQueueTurn = pgTable(
  'mail_queue_turn',
  {
    id: integer('id').primaryKey().default(1),
    /** The company of the last email. The next one is of the company after it. */
    afterOrganisationId: uuid('after_organisation_id')
      .notNull()
      .default('00000000-0000-0000-0000-000000000000'),
    /** Until then nothing is sent. */
    pausedUntil: at('paused_until'),
    /** How many in a row. Each is longer than the one before. */
    pauses: integer('pauses').notNull().default(0),
    /** Since when nothing went out. */
    pausedSince: at('paused_since'),
  },
  (t) => [check('mail_queue_turn_one_row', sql`${t.id} = 1`)],
);

/**
 * What people are to be told by email, one row for each thing. What waits for one person, and is of
 * one kind, goes into one email. Only a change to a sign-in has an email of its own. The text is not
 * here, and no link or address: whoever adds a `kind` writes the email at the moment of sending,
 * from what is true then.
 */
export const mailQueue = pgTable(
  'mail_queue',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    /** No check on it: an API leaves a kind it does not know to a newer one. */
    kind: text('kind').notNull(),
    /** The course it is about, if it is about one. */
    courseId: uuid('course_id'),
    /** Names what is told. A company never adds the same thing twice while the row is there. */
    key: text('key').notNull(),
    state: text('state', { enum: MAIL_QUEUE_STATES }).notNull().default('waiting'),
    /** It may not be sent yet, as its course is not published. Looked at again every minute. */
    held: boolean('held').notNull().default(false),
    /** When to send it or try again; while it is sent, when the server that sends it must be done. */
    sendAt: at('send_at').notNull().defaultNow(),
    tries: integer('tries').notNull().default(0),
    /** How many of the tries the mail server refused for good. */
    refusals: integer('refusals').notNull().default(0),
    /** When to stop trying. Set at the first try, or once the mail server is gone. */
    giveUpAt: at('give_up_at'),
    /** Shared by all that one email says. A server that lost it cannot write how it went. */
    claim: uuid('claim'),
    /** Groups released retries for reporting only. Never authorises a queue update. */
    lastDelivery: uuid('last_delivery'),
    /** A short code of what went wrong last. Never the mail server's words. */
    failure: text('failure'),
    createdAt: at('created_at').notNull().defaultNow(),
    endedAt: at('ended_at'),
  },
  (t) => [
    foreignKey({
      name: 'mail_queue_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'mail_queue_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    unique('mail_queue_key').on(t.organisationId, t.key),
    index('mail_queue_user').on(t.userId),
    index('mail_queue_course').on(t.courseId),
    index('mail_queue_claim').on(t.claim),
    // What can be sent, in the order in which it is taken. Nearly every row is a sent one.
    index('mail_queue_open')
      .on(t.organisationId, sql`(${t.tries} > 0)`, t.sendAt)
      .where(sql`${t.endedAt} is null and not ${t.held}`),
    check(
      'mail_queue_state_known',
      sql`${t.state} in ('waiting', 'sending', 'sent', 'failed', 'unsure')`,
    ),
    check('mail_queue_claimed_to_send', sql`${t.state} <> 'sending' or ${t.claim} is not null`),
    check('mail_queue_failure_is_a_code', sql`${t.failure} ~ '^[A-Z_]{1,40}( [0-9]{1,4})?$'`),
    check(
      'mail_queue_ended_with_date',
      sql`(${t.state} in ('waiting', 'sending')) = (${t.endedAt} is null)`,
    ),
  ],
);
