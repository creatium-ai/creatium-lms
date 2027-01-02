import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { withoutAccents } from '../search-text.js';
import { organisations } from './organisations.js';

export interface ScimName {
  givenName?: string;
  familyName?: string;
  formatted?: string;
}

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** Subject from Keycloak (OIDC `sub`). Empty until the person first signs in. */
    externalId: text('external_id'),
    /** When this account was tied to the person. Empty for those tied before accounts could have several. */
    linkedAt: timestamp('linked_at', { withTimezone: true }),
    email: text('email').notNull(),
    displayName: text('display_name'),
    /** The language of the pages for this person; null for the company's. */
    language: text('language'),
    status: text('status', { enum: ['invited', 'active', 'deactivated'] })
      .notNull()
      .default('invited'),
    /** The learner turned coach memory off for themselves. Nobody asks them first. */
    coachMemoryOff: boolean('coach_memory_off').notNull().default(false),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    /** Who created the row (`manual`, `import`, `scim`, a connector's name) and its id there. */
    source: text('source').notNull().default('manual'),
    sourceId: text('source_id'),
    /** Until provisioned, a person's SCIM userName is their email. */
    scimUserName: text('scim_user_name'),
    scimName: jsonb('scim_name').$type<ScimName>(),
    /** DELETE withdraws the resource from SCIM but keeps the learner's history. */
    scimDeletedAt: timestamp('scim_deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // One account can be in several organisations, and is one person in each.
    uniqueIndex('users_external_id_org').on(t.externalId, t.organisationId),
    uniqueIndex('users_org_email').on(t.organisationId, t.email),
    uniqueIndex('users_org_source_source_id').on(t.organisationId, t.source, t.sourceId),
    uniqueIndex('users_org_scim_user_name').on(
      t.organisationId,
      sql`lower(coalesce(${t.scimUserName}, ${t.email}))`,
    ),
    // The order of the people list: by name, or by email for someone without one.
    index('users_org_sort_name').on(
      t.organisationId,
      sql`lower(coalesce(${t.displayName}, ${t.email}))`,
      t.id,
    ),
    index('users_org_status_sort_name').on(
      t.organisationId,
      t.status,
      sql`lower(coalesce(${t.displayName}, ${t.email}))`,
      t.id,
    ),
    // Finds a few letters anywhere in a name or an email, whatever their accents (pg_trgm).
    index('users_search').using(
      'gin',
      sql`(${withoutAccents(t.displayName)}) gin_trgm_ops`,
      sql`(${withoutAccents(t.email)}) gin_trgm_ops`,
    ),
    // Target for composite keys that pin a row to the person's organisation.
    unique('users_id_organisation_id_unique').on(t.id, t.organisationId),
    check('users_email_lower_case', sql`${t.email} = lower(${t.email})`),
    check('users_status_known', sql`${t.status} in ('invited', 'active', 'deactivated')`),
    check(
      'users_deactivated_has_date',
      sql`(${t.status} = 'deactivated') = (${t.deactivatedAt} is not null)`,
    ),
  ],
);

// Must stay the expression of `users_org_sort_name`, or the list stops reading in index order.
export const personSortName = sql<string>`lower(coalesce(${users.displayName}, ${users.email}))`;
