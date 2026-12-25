import { and, asc, count, eq, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type AuditActor, recordAudit, type Transaction } from './audit.js';
import {
  type BrandLookRow,
  type NewBrandPicture,
  saveBrandLook,
  saveBrandPicture,
} from './brand.js';
import { holdCompanyCount, takePlace } from './company-count.js';
import { insertRole } from './people/roles.js';
import { brandLogos, organisations, organisationSetups, roleAssignments, users } from './schema.js';
import { type Database } from './sign-in.js';

export interface AccountLms {
  id: string;
  name: string;
  slug: string | null;
  /** The version of its logo. */
  logo: string | null;
  /** Roles across the whole organisation. */
  roles: string[];
  /** Roles over one unit of it only. */
  unitRoles: string[];
}

/** The open organisations an account may use, by name. Never says what became of the others. */
export async function lmsOfAccount(db: Database, subject: string): Promise<AccountLms[]> {
  const rows = await db
    .select({
      id: organisations.id,
      name: organisations.name,
      slug: organisations.slug,
      logo: brandLogos.version,
      role: roleAssignments.role,
      orgUnitId: roleAssignments.orgUnitId,
    })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .leftJoin(brandLogos, eq(brandLogos.organisationId, organisations.id))
    .leftJoin(roleAssignments, eq(roleAssignments.userId, users.id))
    .where(
      and(
        eq(users.externalId, subject),
        ne(users.status, 'deactivated'),
        isNull(organisations.closedAt),
      ),
    )
    .orderBy(sql`lower(${organisations.name})`, asc(organisations.id), asc(roleAssignments.role));
  const found = new Map<string, AccountLms>();
  for (const { role, orgUnitId, ...lms } of rows) {
    const one = found.get(lms.id) ?? { ...lms, roles: [], unitRoles: [] };
    const held = orgUnitId === null ? one.roles : one.unitRoles;
    if (role !== null && !held.includes(role)) {
      held.push(role);
    }
    found.set(lms.id, one);
  }
  return [...found.values()];
}

/** Whether the account is, or was, a person in any organisation, by whatever email. */
export async function accountIsSomebody(db: Database, subject: string): Promise<boolean> {
  const [found] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.externalId, subject))
    .limit(1);
  return found !== undefined;
}

/** How many open organisations this account made with "New LMS". */
export async function lmsMadeBy(db: Database, subject: string): Promise<number> {
  const [row] = await db
    .select({ made: count() })
    .from(organisations)
    .where(and(eq(organisations.createdBySubject, subject), isNull(organisations.closedAt)));
  return row.made;
}

/**
 * Whether the person's sign-in account is really used in another organisation: somebody there has
 * signed in with it. An address typed in elsewhere counts for nothing, or any admin could make an
 * account look shared. For the server only: the answer would tell an admin about an account.
 */
export async function hasSharedSignIn(db: Database, personId: string): Promise<boolean> {
  const other = alias(users, 'other');
  const [found] = await db
    .select({ id: other.id })
    .from(users)
    .innerJoin(
      other,
      and(
        ne(other.organisationId, users.organisationId),
        isNotNull(other.externalId),
        // Before this person's first sign-in the address is all there is to go by.
        or(
          eq(other.externalId, users.externalId),
          and(isNull(users.externalId), eq(other.email, users.email)),
        ),
      ),
    )
    .where(eq(users.id, personId))
    .limit(1);
  return found !== undefined;
}

export interface NewLms {
  account: { subject: string; email: string; displayName: string };
  name: string;
  slug: string;
  look?: BrandLookRow;
  logo?: NewBrandPicture;
  role: string;
  requestId: string | null;
  maxPerAccount: number;
  maxCompanies?: number;
  /** The first visit opens the setup, as after a sign-up. */
  setupToDo?: true;
}

/** `companies`: how many there are with this one, where there is a limit. */
export type MadeLms = { actor: AuditActor; companies?: number } | 'taken' | 'too_many' | 'full';

async function firstPerson(tx: Transaction, organisationId: string, wanted: NewLms) {
  const { account, role, requestId } = wanted;
  const { subject, email, displayName } = account;
  const values = { organisationId, email: sql`lower(${email})`, displayName, externalId: subject };
  const [person] = await tx
    .insert(users)
    .values({ ...values, status: 'active', linkedAt: sql`now()` })
    .returning({ id: users.id });
  const actor = { organisationId, id: person.id, requestId };
  await insertRole(tx, actor, { userId: person.id, role });
  await recordAudit(tx, actor, { action: 'person.created', targetId: person.id, details: {} });
  await recordAudit(tx, actor, { action: 'role.given', targetId: person.id, details: { role } });
  return actor;
}

/** Makes an organisation with the account as its only admin, or nothing at all. */
export function createLms(db: Database, wanted: NewLms): Promise<MadeLms> {
  const { account, name, slug, look, logo, maxPerAccount, maxCompanies } = wanted;
  return db.transaction(async (tx) => {
    await holdCompanyCount(tx);
    if ((await lmsMadeBy(tx, account.subject)) >= maxPerAccount) {
      return 'too_many';
    }
    const companies = await takePlace(tx, maxCompanies);
    if (companies === 'full') {
      return 'full';
    }
    const [company] = await tx
      .insert(organisations)
      .values({ name, slug, createdBySubject: account.subject })
      .onConflictDoNothing({ target: organisations.slug })
      .returning({ id: organisations.id });
    if (!company) {
      return 'taken';
    }
    const actor = await firstPerson(tx, company.id, wanted);
    if (!wanted.setupToDo) {
      await tx.insert(organisationSetups).values({ organisationId: company.id });
    }
    if (look) {
      await saveBrandLook(tx, actor, look);
    }
    if (logo) {
      await saveBrandPicture(tx, actor, 'logo', logo);
    }
    return companies === undefined ? { actor } : { actor, companies };
  });
}
