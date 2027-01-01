import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

const at = (name: string) => timestamp(name, { withTimezone: true });
const company = () => organisations.id;
const cascade = { onDelete: 'cascade' } as const;

/** Whether people with a work address may join a company by themselves. No row: they may not. */
export const companyRegistrations = pgTable(
  'company_registrations',
  {
    organisationId: uuid('organisation_id').primaryKey().references(company, cascade),
    enabled: boolean('enabled').notNull().default(false),
    /** An admin says yes to each person first. */
    needsApproval: boolean('needs_approval').notNull().default(true),
    /** What comes after the @, in lower case. Another name under one of these does not count. */
    domains: text('domains').array().notNull().default([]),
    /** One more after each change: a save from an older one is refused. */
    revision: integer('revision').notNull().default(0),
  },
  (t) => [
    check('company_registrations_domains', sql`cardinality(${t.domains}) <= 20`),
    check(
      'company_registrations_on_with_domain',
      sql`not ${t.enabled} or cardinality(${t.domains}) > 0`,
    ),
  ],
);

/**
 * Somebody who asked to join. First the code that was mailed to them, then, where an admin decides,
 * the wait for a yes. Nobody is a person of the company by being in here.
 */
export const companyJoinRequests = pgTable(
  'company_join_requests',
  {
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id').notNull().references(company, cascade),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    tries: integer('tries').notNull().default(0),
    /** When the code stops working, and later when the wait for an admin ends. */
    expiresAt: at('expires_at').notNull(),
    /** When the code was right. Empty before that. */
    confirmedAt: at('confirmed_at'),
  },
  (t) => [
    index('company_join_requests_email').on(t.email),
    index('company_join_requests_expiry').on(t.expiresAt),
    uniqueIndex('company_join_requests_one_waiting')
      .on(t.organisationId, t.email)
      .where(sql`${t.confirmedAt} is not null`),
    check('company_join_requests_lower_case', sql`${t.email} = lower(${t.email})`),
    check('company_join_requests_tries', sql`${t.tries} >= 0`),
  ],
);
