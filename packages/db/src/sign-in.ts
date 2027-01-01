import { and, asc, eq, sql } from 'drizzle-orm';
import { type PgDatabase, type PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { CompanyClosedError, openOrganisation } from './company-access.js';
import * as schema from './schema.js';
import { countsForAssistant, grantsMatch, syncGroupRoles } from './sign-in-groups.js';

const { organisations, roleAssignments, users } = schema;

/** Any Postgres driver Drizzle supports, so the same code runs on the server and in tests. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface SignedInPerson {
  id: string;
  organisationId: string;
  email: string;
  displayName: string | null;
  status: (typeof users.$inferSelect)['status'];
  /** Roles held over the whole organisation. Roles over one unit are not included. */
  roles: string[];
  /** Roles held over one unit and what is below it. Left out when there are none. */
  unitRoles?: UnitRoleRow[];
  /** Set when the same account may use another organisation too. */
  elsewhere?: true;
  /** Set when a group of the organisation is linked to a directory group. */
  followsDirectory?: true;
  /** For an assistant: a role from a sign-in group is left out until they open this LMS again. */
  rolesNeedSignIn?: true;
}

export interface UnitRoleRow {
  role: string;
  orgUnitId: string;
}

interface RoleRow {
  role: string | null;
  orgUnitId: string | null;
}

// Two sources can give the same role over the same unit; it is held once.
function unitRolesIn(rows: RoleRow[]): UnitRoleRow[] {
  const held = new Map<string, UnitRoleRow>();
  for (const { role, orgUnitId } of rows) {
    if (role !== null && orgUnitId !== null) {
      held.set(`${role} ${orgUnitId}`, { role, orgUnitId });
    }
  }
  return [...held.values()];
}

// Oldest link first. It never changes once made, so "the first" is the same one for good.
export async function signInRows(db: Database, subject: string) {
  return db
    .select({
      closedAt: organisations.closedAt,
      id: users.id,
      organisationId: users.organisationId,
      email: users.email,
      displayName: users.displayName,
      status: users.status,
      role: roleAssignments.role,
      orgUnitId: roleAssignments.orgUnitId,
      source: roleAssignments.source,
      signedInAt: roleAssignments.signedInAt,
      linked: sql<boolean>`exists (select 1 from groups g
        where g.organisation_id = ${users.organisationId} and g.directory_path is not null)`,
    })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .leftJoin(roleAssignments, eq(roleAssignments.userId, users.id))
    .where(eq(users.externalId, subject))
    .orderBy(
      sql`${users.linkedAt} asc nulls first`,
      asc(users.createdAt),
      asc(users.id),
      asc(roleAssignments.role),
      asc(roleAssignments.orgUnitId),
    );
}

type Rows = Awaited<ReturnType<typeof signInRows>>;

/** Which of an account's organisations a request is for. */
export type WhichOrganisation =
  /** The first one the account was tied to, whatever became of it. For a token without a browser. */
  | 'first'
  /** The only one it has. An account that is in more than one gets none. */
  | 'only'
  /** The one the browser last opened. Taken only when the account may use it, else the first it may. */
  | { opened: string | undefined }
  /**
   * This one and no other, for a sign-in service that speaks for one organisation. With `alone`
   * only when the account has no other.
   */
  | { in: string; alone?: true };

const isOne = (rows: Rows): boolean => rows.every((row) => row.id === rows[0].id);

const usable = ({ closedAt, status }: Rows[number]): boolean =>
  closedAt === null && status !== 'deactivated';

const needsOne = (which: WhichOrganisation): boolean =>
  which === 'only' || (typeof which === 'object' && 'in' in which && which.alone === true);

/** The row that says who the account is on this request. */
function chosenRow(rows: Rows, which: WhichOrganisation): Rows[number] | undefined {
  if (needsOne(which) && !isOne(rows)) {
    return undefined;
  }
  if (typeof which === 'string') {
    return rows[0];
  }
  const mine = 'in' in which ? rows.filter((row) => row.organisationId === which.in) : rows;
  const open = mine.filter(usable);
  const opened =
    'opened' in which ? open.find((row) => row.organisationId === which.opened) : undefined;
  return opened ?? open[0] ?? mine[0];
}

/** The rows of one organisation: every later step sees this person and no other. */
function rowsOfOne(rows: Rows, which: WhichOrganisation): Rows {
  const chosen = chosenRow(rows, which);
  // No synchronising roles or accepting an invitation for a closed company.
  if (chosen?.closedAt) {
    throw new CompanyClosedError();
  }
  return rows.filter((row) => row.id === chosen?.id);
}

export function personIn(all: Rows, rows: Rows): SignedInPerson | undefined {
  if (rows.length === 0) {
    return undefined;
  }
  const {
    closedAt: _closed,
    role: _role,
    orgUnitId: _orgUnitId,
    source: _source,
    signedInAt: _signedInAt,
    linked,
    ...person
  } = rows[0];
  const wide = rows.flatMap((row) =>
    row.role !== null && row.orgUnitId === null ? [row.role] : [],
  );
  const unitRoles = unitRolesIn(rows);
  const another = all.some((row) => row.id !== person.id && usable(row));
  return {
    ...person,
    roles: [...new Set(wide)],
    ...(unitRoles.length > 0 ? { unitRoles } : {}),
    ...(another ? { elsewhere: true as const } : {}),
    ...(linked ? { followsDirectory: true as const } : {}),
  };
}

const howMany = ({ roles, unitRoles = [] }: SignedInPerson): number =>
  roles.length + unitRoles.length;

/**
 * The person as stored, for an assistant. It never syncs sign-in groups, as its token names none,
 * so a role from one counts only for a while after the person signed in to the LMS itself.
 */
export async function findPersonBySubject(
  db: Database,
  subject: string,
  which: WhichOrganisation = 'first',
): Promise<SignedInPerson | undefined> {
  const all = await signInRows(db, subject);
  const rows = rowsOfOne(all, which);
  const stored = personIn(all, rows);
  const person = personIn(
    all,
    rows.map((row) => (countsForAssistant(row) ? row : { ...row, role: null })),
  );
  return stored && person && howMany(person) < howMany(stored)
    ? { ...person, rolesNeedSignIn: true }
    : person;
}

/**
 * Use the token on this request. Missing groups also withdraw earlier mapped grants. `signIn` is
 * when the person signed in, as the token says.
 */
export async function findPersonForSignIn(
  db: Database,
  subject: string,
  groups: string[] = [],
  which: WhichOrganisation = 'first',
  signIn?: Date,
): Promise<SignedInPerson | undefined> {
  const all = await signInRows(db, subject);
  const rows = rowsOfOne(all, which);
  const person = rows[0];
  if (
    !person ||
    person.status === 'deactivated' ||
    (await grantsMatch(db, person, groups, rows, signIn))
  ) {
    return personIn(all, rows);
  }
  const { id, organisationId } = person;
  return db.transaction(async (tx) => {
    // Serialise changes for one person through the final read, even for different tokens.
    const [held] = await tx
      .select({ id: users.id, organisationId: users.organisationId, status: users.status })
      .from(users)
      .where(and(eq(users.id, id), eq(users.externalId, subject)))
      .for('no key update');
    if (!held) {
      return undefined;
    }
    if (held.status !== 'deactivated') {
      await syncGroupRoles(tx, held, groups, signIn);
    }
    // Asked for by name: another of the account's organisations must not take its place here.
    const now = await signInRows(tx, subject);
    return personIn(
      now,
      rowsOfOne(now, typeof which === 'string' ? which : { in: organisationId }),
    );
  });
}

/** A sync can add a person with their sign-in id already set; this records their first visit. */
export async function markSignedIn(db: Database, id: string): Promise<void> {
  await db
    .update(users)
    .set({ status: 'active' })
    .where(
      and(eq(users.id, id), eq(users.status, 'invited'), openOrganisation(users.organisationId)),
    );
}
