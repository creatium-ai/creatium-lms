import { and, eq, isNull } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { haveOwnSignIn } from '../google-accounts.js';
import { organisations, roleAssignments, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { readRegistration } from './settings.js';

export interface JoinableCompany {
  organisationId: string;
  name: string;
  needsApproval: boolean;
  /** Somebody who was let in, or invited, and never signed in. They hold no role. */
  waitingPerson?: string;
}

/** All that comes after the last @. Another name under a domain of the list is not that domain. */
const domainOf = (email: string): string => email.slice(email.lastIndexOf('@') + 1).toLowerCase();

/** The person with this address, and whether joining again may give them a way in. */
async function holderOf(tx: Database | Transaction, organisationId: string, email: string) {
  const [row] = await tx
    .select({
      id: users.id,
      status: users.status,
      signedIn: users.externalId,
      role: roleAssignments.role,
    })
    .from(users)
    .leftJoin(roleAssignments, eq(roleAssignments.userId, users.id))
    .where(and(eq(users.organisationId, organisationId), eq(users.email, email.toLowerCase())))
    .limit(1);
  // Whoever was invited with a role comes in by that invite: joining never leads to a right.
  const mayReturn = row && row.status === 'invited' && row.signedIn === null && row.role === null;
  return { isSomebody: row !== undefined, waitingPerson: mayReturn ? row.id : undefined };
}

/**
 * The company, when this address may join it now. Undefined for every other reason, and the reason
 * is not told apart: no such company, closed, not turned on, another domain, its own sign-in
 * service, or somebody who is in it already or was turned off.
 */
export async function joinableCompany(
  db: Database | Transaction,
  company: { slug: string } | { organisationId: string },
  email: string,
): Promise<JoinableCompany | undefined> {
  const which =
    'slug' in company
      ? eq(organisations.slug, company.slug)
      : eq(organisations.id, company.organisationId);
  const [found] = await db
    .select({ organisationId: organisations.id, name: organisations.name })
    .from(organisations)
    .where(and(which, isNull(organisations.closedAt)));
  if (!found) {
    return undefined;
  }
  const { organisationId } = found;
  const { enabled, needsApproval, domains } = await readRegistration(db, organisationId);
  if (!enabled || !domains.includes(domainOf(email))) {
    return undefined;
  }
  const { isSomebody, waitingPerson } = await holderOf(db, organisationId, email);
  if ((isSomebody && !waitingPerson) || (await haveOwnSignIn(db, [organisationId]))) {
    return undefined;
  }
  return { ...found, needsApproval, waitingPerson };
}
