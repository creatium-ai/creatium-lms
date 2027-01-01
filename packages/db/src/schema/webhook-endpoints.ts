import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

// Same list as WEBHOOK_EVENTS in @open-lms/contracts; the API's types keep them equal.
export const WEBHOOK_EVENT_TYPES = ['course.completed', 'course.assigned'] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

const EVENT_LIST = sql.raw(WEBHOOK_EVENT_TYPES.map((name) => `'${name}'`).join(', '));
const time = (name: string) => timestamp(name, { withTimezone: true });

/** An address of a company's own system that is told when something happened. */
export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    events: text('events', { enum: WEBHOOK_EVENT_TYPES }).array().notNull(),
    /** Without it only ids leave the LMS. */
    withNameAndEmail: boolean('with_name_and_email').notNull().default(false),
    isOn: boolean('is_on').notNull().default(true),
    /** What signs each webhook, encrypted by the API. The database never holds what opens it. */
    sealedSecret: text('sealed_secret').notNull(),
    sealedWith: text('sealed_with').notNull(),
    /** The secret before this one. It signs too, until `old_secret_until`. */
    oldSealedSecret: text('old_sealed_secret'),
    oldSealedWith: text('old_sealed_with'),
    oldSecretUntil: time('old_secret_until'),
    /** One more after each change: a save from an older one is refused. */
    revision: integer('revision').notNull().default(0),
    createdAt: time('created_at').notNull().defaultNow(),
    updatedAt: time('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for a key that ties something to an endpoint of its own company.
    unique('webhook_endpoints_company').on(t.id, t.organisationId),
    index('webhook_endpoints_list').on(t.organisationId, t.createdAt, t.id),
    check('webhook_endpoints_url', sql`${t.url} ~ '^https?://[^[:space:]]+$'`),
    check('webhook_endpoints_no_login', sql`${t.url} !~ '^https?://[^/?#]*@'`),
    check(
      'webhook_endpoints_events',
      sql`cardinality(${t.events}) > 0 and ${t.events} <@ array[${EVENT_LIST}]::text[]`,
    ),
    check(
      'webhook_endpoints_old_secret',
      sql`num_nonnulls(${t.oldSealedSecret}, ${t.oldSealedWith}, ${t.oldSecretUntil}) in (0, 3)`,
    ),
  ],
);
