import { and, asc, eq, ne, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { companyPolicies, companyPolicyVersions, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CompanyPolicyRow, type PolicyContent } from './types.js';

const p = companyPolicies;

type Words = Pick<typeof p.$inferSelect, 'body' | 'url' | 'doc'>;
export const WORDS = { body: p.body, url: p.url, doc: p.doc };

/** The words of a row. A page is read by its contract before it is sent on. */
export function contentOf({ body, url, doc }: Words): PolicyContent {
  if (doc !== null) {
    return { kind: 'page', doc };
  }
  return url === null ? { kind: 'text', text: body ?? '' } : { kind: 'link', url };
}

/** Everybody who can sign in now. What a person who left accepted stays where it is. */
export const isAsked = (organisationId: string) =>
  and(eq(users.organisationId, organisationId), ne(users.status, 'deactivated'));

/**
 * Whether a version that was accepted still counts. Of a policy no longer used each one does: nobody
 * can accept a newer one.
 */
export const counts = sql`(accepted.version >= ${p.acceptFrom} or ${p.stoppedAt} is not null)`;

/** Whether this person accepted the policy, in a version that still counts. */
export const hasAccepted = (userId: SQL): SQL<boolean> => sql<boolean>`exists (
  select 1 from company_policy_acceptances accepted
  where accepted.user_id = ${userId} and accepted.policy_id = ${p.id}
    and ${counts})`;

const asked = sql`from users person
  where person.organisation_id = ${p.organisationId} and person.status <> 'deactivated'`;

const COLUMNS = {
  id: p.id,
  title: p.title,
  ...WORDS,
  mustAccept: p.mustAccept,
  version: p.version,
  acceptFrom: p.acceptFrom,
  revision: p.revision,
  stoppedAt: p.stoppedAt,
  publishedAt: companyPolicyVersions.publishedAt,
  people: sql<number>`(select count(*)::int ${asked})`,
  accepted: sql<number>`(select count(*)::int ${asked} and ${hasAccepted(sql`person.id`)})`,
};

const selectPolicies = (db: Database | Transaction, organisationId: string, id?: string) =>
  db
    .select(COLUMNS)
    .from(p)
    .leftJoin(
      companyPolicyVersions,
      and(
        eq(companyPolicyVersions.policyId, p.id),
        eq(companyPolicyVersions.version, p.version),
        eq(companyPolicyVersions.organisationId, organisationId),
      ),
    )
    .where(and(eq(p.organisationId, organisationId), id === undefined ? undefined : eq(p.id, id)))
    .orderBy(sql`${p.stoppedAt} is not null`, asc(p.createdAt), asc(p.id));

type Selected = Awaited<ReturnType<typeof selectPolicies>>[number];

const rowOf = ({ body, url, doc, acceptFrom: _from, ...rest }: Selected): CompanyPolicyRow => ({
  ...rest,
  content: contentOf({ body, url, doc }),
});

/** Every policy of the company, drafts as well, in the order people are asked. Last those no longer used. */
export async function listCompanyPolicies(
  db: Database,
  organisationId: string,
): Promise<CompanyPolicyRow[]> {
  return (await selectPolicies(db, organisationId)).map(rowOf);
}

export async function findCompanyPolicy(
  db: Database | Transaction,
  organisationId: string,
  id: string,
): Promise<CompanyPolicyRow | undefined> {
  const [row] = await selectPolicies(db, organisationId, id);
  return row && rowOf(row);
}
