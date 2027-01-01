import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { MAX_STORED_PAGE, type StoredPageDoc } from './lesson-pages.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();
const cascade = 'cascade';

/**
 * The words of a policy: a page in `doc`, plain text in `body`, or the address of the page of the
 * company that has them. Always one of the three.
 */
const words = () => ({
  title: text('title').notNull(),
  body: text('body'),
  url: text('url'),
  doc: jsonb('doc').$type<StoredPageDoc>(),
});
const wordChecks = (name: string, t: Record<'title' | 'body' | 'url' | 'doc', AnyPgColumn>) => [
  check(`${name}_title`, sql`char_length(${t.title}) between 1 and 120`),
  check(`${name}_one_content`, sql`num_nonnulls(${t.body}, ${t.url}, ${t.doc}) = 1`),
  check(`${name}_https`, sql`${t.url} like 'https://%'`),
  check(
    `${name}_doc_size`,
    sql`jsonb_typeof(${t.doc}) = 'object'
        and octet_length(${t.doc}::text) <= ${sql.raw(String(MAX_STORED_PAGE))}`,
  ),
];

/** What a company asks its people to read. As it is now; what people accepted is a version. */
export const companyPolicies = pgTable(
  'company_policies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: cascade }),
    ...words(),
    mustAccept: boolean('must_accept').notNull().default(true),
    /** The published version. 0: a draft, which only admins see. */
    version: integer('version').notNull().default(0),
    /** The oldest version that still counts as accepted. */
    acceptFrom: integer('accept_from').notNull().default(0),
    /** One more after each change: a save from an older one is refused. */
    revision: integer('revision').notNull().default(0),
    /** Since when nobody reads or accepts it any more. Who accepted it stays. */
    stoppedAt: timestamp('stopped_at', { withTimezone: true }),
    createdAt: at('created_at'),
    updatedAt: at('updated_at').$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for the key that ties a version to a policy of its own company.
    unique('company_policies_company').on(t.id, t.organisationId),
    index('company_policies_list').on(t.organisationId, t.createdAt, t.id),
    check('company_policies_versions', sql`${t.acceptFrom} between 0 and ${t.version}`),
    ...wordChecks('company_policies', t),
  ],
);

/** The words of each version, as people read them. A trigger refuses to change one. */
export const companyPolicyVersions = pgTable(
  'company_policy_versions',
  {
    policyId: uuid('policy_id').notNull(),
    version: integer('version').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    ...words(),
    publishedAt: at('published_at'),
  },
  (t) => [
    primaryKey({ name: 'company_policy_versions_pk', columns: [t.policyId, t.version] }),
    unique('company_policy_versions_company').on(t.policyId, t.version, t.organisationId),
    index('company_policy_versions_of_company').on(t.organisationId),
    foreignKey({
      name: 'company_policy_versions_policy',
      columns: [t.policyId, t.organisationId],
      foreignColumns: [companyPolicies.id, companyPolicies.organisationId],
    }).onDelete(cascade),
    check('company_policy_versions_from_one', sql`${t.version} > 0`),
    ...wordChecks('company_policy_versions', t),
  ],
);

/** Who accepted which version, and when. A trigger refuses to change one. */
export const companyPolicyAcceptances = pgTable(
  'company_policy_acceptances',
  {
    userId: uuid('user_id').notNull(),
    policyId: uuid('policy_id').notNull(),
    version: integer('version').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    acceptedAt: at('accepted_at'),
  },
  (t) => [
    primaryKey({
      name: 'company_policy_acceptances_pk',
      columns: [t.userId, t.policyId, t.version],
    }),
    index('company_policy_acceptances_of_policy').on(t.policyId, t.version),
    index('company_policy_acceptances_of_company').on(t.organisationId),
    foreignKey({
      name: 'company_policy_acceptances_person',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'company_policy_acceptances_version',
      columns: [t.policyId, t.version, t.organisationId],
      foreignColumns: [
        companyPolicyVersions.policyId,
        companyPolicyVersions.version,
        companyPolicyVersions.organisationId,
      ],
    }).onDelete(cascade),
  ],
);
