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
import { organisations } from './organisations.js';

const company = () =>
  uuid('organisation_id')
    .notNull()
    .references(() => organisations.id, { onDelete: 'cascade' });

export const domainJoinSettings = pgTable(
  'domain_join_settings',
  {
    organisationId: company().primaryKey(),
    enabled: boolean('enabled').notNull().default(false),
    version: integer('version').notNull().default(0),
  },
  (t) => [check('domain_join_version_nonnegative', sql`${t.version} >= 0`)],
);

// Only proven domains go here. A company keeps its claim until an admin removes it.
export const domainJoinDomains = pgTable(
  'domain_join_domains',
  { domain: text('domain').primaryKey(), organisationId: company() },
  (t) => [
    index('domain_join_domains_company').on(t.organisationId),
    check('domain_join_domains_lower_case', sql`${t.domain} = lower(${t.domain})`),
  ],
);

// Separate from company_sign_ups so an older API cannot trade a learner code for a new LMS.
export const domainJoinCodes = pgTable(
  'domain_join_codes',
  {
    id: uuid('id').primaryKey(),
    organisationId: company(),
    version: integer('version').notNull(),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    tries: integer('tries').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('domain_join_codes_company_email').on(t.organisationId, t.email),
    index('domain_join_codes_expiry').on(t.expiresAt),
    check('domain_join_codes_lower_case', sql`${t.email} = lower(${t.email})`),
    check('domain_join_codes_tries_nonnegative', sql`${t.tries} >= 0`),
  ],
);
