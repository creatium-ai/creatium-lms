import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './people.js';

/**
 * Wrong sign-up codes of the last day, for all of an email's codes together. A right one signs an
 * existing person in, so guessing must not start afresh with every new code. Only a digest of the
 * email is kept, as these rows outlive the sign-up and may be about a stranger.
 */
export const companySignUpWrongCodes = pgTable(
  'company_sign_up_wrong_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    emailHash: text('email_hash').notNull(),
    typedAt: timestamp('typed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('company_sign_up_wrong_codes_email').on(t.emailHash, t.typedAt),
    index('company_sign_up_wrong_codes_age').on(t.typedAt),
  ],
);

export const companySignUps = pgTable(
  'company_sign_ups',
  {
    id: uuid('id').primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    codeHash: text('code_hash').notNull(),
    tries: integer('tries').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    organisationId: uuid('organisation_id'),
    personId: uuid('person_id'),
  },
  (t) => [
    index('company_sign_ups_email').on(t.email),
    index('company_sign_ups_expiry').on(t.expiresAt),
    check('company_sign_ups_email_lower_case', sql`${t.email} = lower(${t.email})`),
    check('company_sign_ups_tries_nonnegative', sql`${t.tries} >= 0`),
    check(
      'company_sign_ups_created_together',
      sql`(${t.organisationId} is null) = (${t.personId} is null)`,
    ),
    foreignKey({
      name: 'company_sign_ups_person_organisation_fk',
      columns: [t.personId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
  ],
);
