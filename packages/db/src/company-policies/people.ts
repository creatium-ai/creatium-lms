import { and, asc, eq, or, sql, type SQL } from 'drizzle-orm';
import { type AuditActor, recordAudit } from '../audit.js';
import { afterPosition } from '../groups/read.js';
import { type GroupListPosition } from '../groups/types.js';
import { companyPolicies, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { hasAccepted, isAsked } from './read.js';
import { type PolicyPeopleFilter, type PolicyPersonRow } from './types.js';

const p = companyPolicies;
// The order of every list of people: by name, or by email for someone without one.
const sortName = sql<string>`lower(coalesce(${users.displayName}, ${users.email}))`;

const hasLeft = sql<boolean>`(${users.status} = 'deactivated')`;

/**
 * The newest version this person accepted, when it still counts. Who has left cannot accept a newer
 * one: theirs is the last they accepted.
 */
const newest = (column: SQL) => sql`(
  select ${column} from company_policy_acceptances accepted
  where accepted.user_id = ${users.id} and accepted.policy_id = ${p.id}
    and (accepted.version >= ${p.acceptFrom} or ${hasLeft})
  order by accepted.version desc limit 1)`;

const COLUMNS = {
  id: users.id,
  name: users.displayName,
  email: users.email,
  acceptedAt: newest(sql`accepted.accepted_at`).mapWith({
    mapFromDriverValue: (at: unknown): Date | null => (at === null ? null : new Date(String(at))),
  }),
  acceptedVersion: sql<number | null>`${newest(sql`accepted.version`)}`,
  hasLeft,
  sortName,
};

interface Of {
  organisationId: string;
  policyId: string;
}

/** Those who accepted it, those who did not, or everybody. */
function answered(accepted: boolean | undefined): SQL | undefined {
  const has = hasAccepted(sql`${users.id}`);
  if (accepted === undefined) {
    return undefined;
  }
  return accepted ? has : sql`not ${has}`;
}

const everAccepted = sql`exists (
  select 1 from company_policy_acceptances accepted
  where accepted.user_id = ${users.id} and accepted.policy_id = ${p.id})`;

type Which = Pick<PolicyPeopleFilter, 'accepted' | 'withLeft'>;

const shown = ({ organisationId, policyId }: Of, { accepted, withLeft }: Which) =>
  and(
    eq(users.organisationId, organisationId),
    withLeft ? or(isAsked(organisationId), everAccepted) : isAsked(organisationId),
    eq(p.organisationId, organisationId),
    eq(p.id, policyId),
    answered(accepted),
  );

/** One page of the people who are asked. Nobody for a policy the company does not have. */
export async function listPolicyPeople(
  db: Database,
  of: Of,
  { limit, after, ...which }: PolicyPeopleFilter,
): Promise<{ people: PolicyPersonRow[]; next: GroupListPosition | null }> {
  const rows = await db
    .select(COLUMNS)
    .from(users)
    .innerJoin(p, eq(p.organisationId, users.organisationId))
    .where(and(shown(of, which), ...afterPosition(sortName, sql`${users.id}`, after)))
    .orderBy(asc(sortName), asc(users.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    people: page.map(({ sortName: _sortName, ...person }) => person),
    next: last && rows.length > limit ? { sortName: last.sortName, id: last.id } : null,
  };
}

export async function countPolicyPeople(
  db: Database,
  of: Of,
  accepted: boolean | undefined,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .innerJoin(p, eq(p.organisationId, users.organisationId))
    .where(shown(of, { accepted }));
  return row.count;
}

export const recordPolicyPeopleExport = (
  db: Database,
  actor: AuditActor,
  policyId: string,
  rows: number,
): Promise<void> =>
  db.transaction((tx) =>
    recordAudit(tx, actor, {
      action: 'company_policy.people_exported',
      targetId: policyId,
      details: { lines: String(rows) },
    }),
  );
