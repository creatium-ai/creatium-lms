import { and, asc, eq, exists, inArray, isNotNull, isNull, ne, notLike, sql } from 'drizzle-orm';
import { checkPeopleAdded } from './people/capacity.js';
import { insertRole } from './people/roles.js';
import { SAMPLE_ORGANISATION_ID } from './sample-data/ids.js';
import * as schema from './schema.js';
import { mappingSource } from './sign-in-groups.js';
import { type Database } from './sign-in.js';

const { organisations, organisationSetups, roleAssignments, users } = schema;

export interface FirstAdmin {
  email: string;
  organisationName: string;
  role: string;
  /** The roles that make someone an admin, `role` among them: a holder of any stops recovery. */
  adminRoles: readonly string[];
}

/**
 * `granted`: the person holds the role and can sign in. `ignored`: someone with a direct grant has
 * already signed in. `deactivated` and `ambiguous`: the address belongs to a deactivated person,
 * or to more than one person, so nothing was changed and nobody can get in with it. `sample`: the
 * address belongs to a person in the sample organisation, who is never the install's admin.
 * `closed`: that organisation is closed or there are no open organisations to recover.
 */
export type FirstAdminResult =
  'granted' | 'ignored' | 'deactivated' | 'ambiguous' | 'sample' | 'closed';

const BOOTSTRAP_SOURCE = 'bootstrap';
// Any fixed number: it only has to be the same for every server that starts at once.
const BOOTSTRAP_LOCK = 7_410_265_113;

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

interface Holder {
  id: string;
  organisationId: string;
}

async function hasSignedInHolder(tx: Transaction, roles: readonly string[]): Promise<boolean> {
  const holder = tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, roleAssignments.userId),
        isNotNull(users.externalId),
        eq(users.status, 'active'),
      ),
    );
  const [row] = await tx
    .select({ id: roleAssignments.id })
    .from(roleAssignments)
    .innerJoin(organisations, eq(roleAssignments.organisationId, organisations.id))
    .where(
      and(
        isNull(organisations.closedAt),
        inArray(roleAssignments.role, [...roles]),
        isNull(roleAssignments.orgUnitId),
        // A person who left the directory may never sign in again to lose a mapped grant.
        notLike(roleAssignments.source, mappingSource('%')),
        // A sample person who signs in is not the install's admin.
        ne(roleAssignments.organisationId, SAMPLE_ORGANISATION_ID),
        exists(holder),
      ),
    )
    .limit(1);
  return row !== undefined;
}

async function firstOrganisation(tx: Transaction, name: string): Promise<string | undefined> {
  const [existing] = await tx
    .select({ id: organisations.id, closedAt: organisations.closedAt })
    .from(organisations)
    // Never the sample organisation, which is dated months back and so would always come first.
    .where(ne(organisations.id, SAMPLE_ORGANISATION_ID))
    // Preserve a closed install. Only a genuinely new install needs an organisation.
    .orderBy(
      asc(isNotNull(organisations.closedAt)),
      asc(organisations.createdAt),
      asc(organisations.id),
    )
    .limit(1)
    .for('no key update');
  if (existing) {
    return existing.closedAt ? undefined : existing.id;
  }
  const [created] = await tx.insert(organisations).values({ name }).returning();
  return created.id;
}

// Looked up across the install, as sign-in does: a second row for the address would link nobody.
async function findHolder(tx: Transaction, email: string): Promise<Holder | FirstAdminResult> {
  const people = await tx
    .select({
      id: users.id,
      organisationId: users.organisationId,
      status: users.status,
      closedAt: organisations.closedAt,
    })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(eq(users.email, sql`lower(${email})`))
    .for('no key update');
  const usable = people.filter((person) => person.status !== 'deactivated');
  if (usable.length > 1) {
    return 'ambiguous';
  }
  if (usable.length === 0 && people.length > 0) {
    return 'deactivated';
  }
  if (usable[0]?.closedAt) {
    return 'closed';
  }
  if (usable[0]?.organisationId === SAMPLE_ORGANISATION_ID) {
    return 'sample';
  }
  return usable[0] ?? 'granted';
}

async function createHolder(tx: Transaction, first: FirstAdmin): Promise<Holder | undefined> {
  const organisationId = await firstOrganisation(tx, first.organisationName);
  if (!organisationId) {
    return undefined;
  }
  const [person] = await tx
    .insert(users)
    .values({ organisationId, email: sql`lower(${first.email})`, source: BOOTSTRAP_SOURCE })
    .returning({ id: users.id });
  return { id: person.id, organisationId };
}

async function moveRoleTo(tx: Transaction, holder: Holder, role: string): Promise<void> {
  const open = tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(isNull(organisations.closedAt));
  // An earlier call with a mistyped address: remove the person it made, and any role it gave.
  await tx
    .delete(users)
    .where(
      and(
        inArray(users.organisationId, open),
        eq(users.source, BOOTSTRAP_SOURCE),
        isNull(users.externalId),
        ne(users.id, holder.id),
      ),
    );
  await tx
    .delete(roleAssignments)
    .where(
      and(
        inArray(roleAssignments.organisationId, open),
        eq(roleAssignments.source, BOOTSTRAP_SOURCE),
        eq(roleAssignments.role, role),
        ne(roleAssignments.userId, holder.id),
      ),
    );
  const system = { organisationId: holder.organisationId, id: null, requestId: null };
  await insertRole(tx, system, { userId: holder.id, role, source: BOOTSTRAP_SOURCE });
}

/**
 * Makes sure someone can get in as the first admin. While no admin with a direct grant has signed in
 * and is still active, each call gives the role to `email` and undoes what an earlier call did
 * for another address. So a mistyped address is fixed by starting again, and an install whose
 * admins are all gone can be recovered. Otherwise it does nothing.
 */
export async function bootstrapFirstAdmin(
  db: Database,
  first: FirstAdmin,
): Promise<FirstAdminResult> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${BOOTSTRAP_LOCK})`);
    if (await hasSignedInHolder(tx, first.adminRoles)) {
      return 'ignored';
    }
    const found = await findHolder(tx, first.email);
    if (typeof found === 'string' && found !== 'granted') {
      return found;
    }
    const holder = found === 'granted' ? await createHolder(tx, first) : found;
    if (!holder) {
      return 'closed';
    }
    await moveRoleTo(tx, holder, first.role);
    if (found === 'granted') {
      await checkPeopleAdded(tx, holder.organisationId);
    }
    return 'granted';
  });
}

/**
 * How far an install is with its first admin. `none`: nobody was ever added. `waiting`: only the
 * person a first admin was made for is there, and they have not signed in. `taken`: anyone else
 * exists, someone signed in, or setup was finished, so the install is in use.
 */
export type FirstAdminStanding =
  | { kind: 'none' | 'taken' }
  | { kind: 'waiting'; personId: string; organisationId: string; email: string };

/** Says `taken` in every case of doubt: `none` and `waiting` let a stranger become the admin. */
export async function firstAdminStanding(db: Database): Promise<FirstAdminStanding> {
  const [done] = await db
    .select({ id: organisationSetups.organisationId })
    .from(organisationSetups)
    .where(ne(organisationSetups.organisationId, SAMPLE_ORGANISATION_ID))
    .limit(1);
  const people = await db
    .select()
    .from(users)
    .where(ne(users.organisationId, SAMPLE_ORGANISATION_ID))
    .limit(2);
  if (done || people.length > 1) {
    return { kind: 'taken' };
  }
  if (people.length === 0) {
    return { kind: 'none' };
  }
  const [{ id, organisationId, email, source, externalId, status }] = people;
  return source === BOOTSTRAP_SOURCE && externalId === null && status === 'invited'
    ? { kind: 'waiting', personId: id, organisationId, email }
    : { kind: 'taken' };
}
