import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { ltiTools } from './lti-tools.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

export const WEBHOOK_DELIVERY_STATES = ['waiting', 'sent', 'failed'] as const;

const at = (name: string) => timestamp(name, { withTimezone: true });

/** An address of another system that a company wants told. Without a row nothing is sent. */
export const webhooks = pgTable(
  'webhooks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** The outside tool it belongs to, whose ids for people it uses. Without one it has its own. */
    toolId: uuid('tool_id'),
    /** The system that manages the people: it has the ids the directory sync gives, which are ours. */
    directoryIds: boolean('directory_ids').notNull().default(false),
    url: text('url').notNull(),
    /** No check on their names: an API leaves one it does not know to a newer API. */
    events: text('events').array().notNull(),
    /** Opens only for this row and this address. */
    sealedSecret: text('sealed_secret').notNull(),
    sealedWith: text('sealed_with').notNull(),
    /** The secret before this one. Until then messages are signed with it too. */
    oldSealedSecret: text('old_sealed_secret'),
    oldSealedWith: text('old_sealed_with'),
    oldSecretUntil: at('old_secret_until'),
    /** One more after each change: a change made from an older one is refused. */
    revision: integer('revision').notNull().default(0),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('webhooks_id_organisation').on(t.id, t.organisationId),
    unique('webhooks_url').on(t.organisationId, t.url),
    foreignKey({
      name: 'webhooks_tool_fk',
      columns: [t.toolId, t.organisationId],
      foreignColumns: [ltiTools.id, ltiTools.organisationId],
    }).onDelete('cascade'),
    check('webhooks_one_kind_of_ids', sql`not ${t.directoryIds} or ${t.toolId} is null`),
    check('webhooks_https', sql`${t.url} like 'https://%'`),
    check(
      'webhooks_old_secret',
      sql`num_nonnulls(${t.oldSealedSecret}, ${t.oldSealedWith}, ${t.oldSecretUntil}) in (0, 3)`,
    ),
  ],
);

/** A person's id for one webhook that belongs to no tool: random, as `lti_subjects` is for a tool. */
export const webhookSubjects = pgTable(
  'webhook_subjects',
  {
    webhookId: uuid('webhook_id').notNull(),
    userId: uuid('user_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    subject: uuid('subject').notNull().defaultRandom(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'webhook_subjects_pk', columns: [t.webhookId, t.userId] }),
    uniqueIndex('webhook_subjects_webhook_subject').on(t.webhookId, t.subject),
    index('webhook_subjects_user').on(t.userId),
    foreignKey({
      name: 'webhook_subjects_webhook_fk',
      columns: [t.webhookId, t.organisationId],
      foreignColumns: [webhooks.id, webhooks.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'webhook_subjects_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
  ],
);

/**
 * The messages, one row for each address. Triggers add them in the transaction of the change, so
 * every way to enroll or finish is told of. The id is the id of the message.
 */
export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    webhookId: uuid('webhook_id').notNull(),
    event: text('event').notNull(),
    /** Whom and which course it is about. A test is about nobody. */
    userId: uuid('user_id'),
    courseId: uuid('course_id'),
    /** As it was then, so that each try says the same. */
    courseTitle: text('course_title'),
    certificateId: uuid('certificate_id'),
    happenedAt: at('happened_at').notNull(),
    state: text('state', { enum: WEBHOOK_DELIVERY_STATES }).notNull().default('waiting'),
    /** Counted before a try, so a server that lost its turn cannot write how it went. */
    tries: integer('tries').notNull().default(0),
    /** When to try; while it is tried, when another server may. */
    sendAt: at('send_at').notNull().defaultNow(),
    httpStatus: integer('http_status'),
    /** A short code. Never what the address answered. */
    failure: text('failure'),
    createdAt: at('created_at').notNull().defaultNow(),
    endedAt: at('ended_at'),
  },
  (t) => [
    foreignKey({
      name: 'webhook_deliveries_webhook_fk',
      columns: [t.webhookId, t.organisationId],
      foreignColumns: [webhooks.id, webhooks.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'webhook_deliveries_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'webhook_deliveries_course_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('webhook_deliveries_newest').on(t.webhookId, t.createdAt),
    index('webhook_deliveries_open')
      .on(t.webhookId, t.sendAt)
      .where(sql`${t.endedAt} is null`),
    index('webhook_deliveries_ended').on(t.endedAt),
    index('webhook_deliveries_user').on(t.userId),
    index('webhook_deliveries_course').on(t.courseId),
    check('webhook_deliveries_state', sql`${t.state} in ('waiting', 'sent', 'failed')`),
    check(
      'webhook_deliveries_ended_with_date',
      sql`(${t.state} = 'waiting') = (${t.endedAt} is null)`,
    ),
    check('webhook_deliveries_failure_code', sql`${t.failure} ~ '^[A-Z_]{1,40}$'`),
  ],
);
