import { and, eq, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { MANUAL } from '../held-by-hand.js';
import { orgUnitMembers, roleAssignments, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { isFromDirectory } from './own-name.js';
import { type PersonStatus } from './types.js';

/** What they have before a file changes it. */
export interface WorkHere {
  /** With the name they are shown by: their email when they have none. */
  manager: { id: string; name: string } | null;
  startDate: string | null;
}

/** Someone who is here already, as far as a file of people can be about them. */
export interface PersonHere {
  id: string;
  email: string;
  displayName: string | null;
  status: PersonStatus;
  /** A directory or a sync gives them their name, so another one would not last. */
  fromDirectory: boolean;
  /** Roles across the organisation, whoever gave them. */
  roles: string[];
  /** Every team or division they are placed in, whoever placed them. */
  unitIds: string[];
  /** Those of them that somebody other than a person by hand placed them in. */
  syncedUnitIds: string[];
  /** Null when nothing was ever kept about it. */
  work?: WorkHere | null;
}

// One parameter whatever the number of rows: Postgres takes at most 65,535 in a statement. And an
// array, not a list to join with: for a company it has no statistics on yet, Postgres plans that
// join for one person and then compares everyone with every line.
export const isOneOf = (column: SQLWrapper, values: readonly string[]): SQL =>
  sql`${column} = any (${sql.param([...values])}::text[])`;
export const hasIdOf = (column: SQLWrapper, ids: readonly string[]): SQL =>
  sql`${column} = any (${sql.param([...ids])}::uuid[])`;

const syncName = sql<string>`lower(coalesce(${users.scimUserName}, ${users.email}))`;
const atAddress = (emails: readonly string[]) =>
  or(isOneOf(users.email, emails), isOneOf(syncName, emails));

/** Those of these emails that nobody new can have: someone's email, or their name in a sync. */
export async function takenEmails(
  db: Database,
  organisationId: string,
  emails: readonly string[],
): Promise<Set<string>> {
  const rows = await db
    .select({ email: users.email, syncName })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), atAddress(emails)));
  return new Set(rows.flatMap((row) => [row.email, row.syncName]));
}

// Inside a sub-select a bare column loses its table's name, and `id` would be the other table's.
const personId = sql`${sql`${users.id}`}`;
const roles = sql<string[]>`(select coalesce(json_agg(distinct held.role), '[]')
  from ${roleAssignments} held
  where held.user_id = ${personId} and held.org_unit_id is null)`;
const unitIds = sql<string[]>`(select coalesce(json_agg(distinct held.org_unit_id), '[]')
  from ${orgUnitMembers} held where held.user_id = ${personId})`;
const syncedUnitIds = sql<string[]>`(select coalesce(json_agg(distinct held.org_unit_id), '[]')
  from ${orgUnitMembers} held where held.user_id = ${personId} and held.source <> ${MANUAL})`;

const work = sql<WorkHere | null>`(select json_build_object(
    'manager', case when boss.id is not null then json_build_object(
      'id', boss.id, 'name', coalesce(boss.display_name, boss.email)) end,
    'startDate', held.start_date)
  from work_details held left join users boss on boss.id = held.direct_manager_id
  where held.user_id = ${personId})`;

async function readHere(db: Database, organisationId: string, which: SQL | undefined) {
  const rows = await db
    .select({ row: users, syncName, roles, unitIds, syncedUnitIds, work })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), which));
  return rows.map(({ row, ...rest }) => ({
    syncName: rest.syncName,
    person: {
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      status: row.status,
      fromDirectory: isFromDirectory(row),
      roles: rest.roles,
      unitIds: rest.unitIds,
      syncedUnitIds: rest.syncedUnitIds,
      work: rest.work,
    } satisfies PersonHere,
  }));
}

/** Who has these emails, by email or by their name in a sync. The email comes first. */
export async function peopleAt(
  db: Database,
  organisationId: string,
  emails: readonly string[],
): Promise<Map<string, PersonHere>> {
  const found = await readHere(db, organisationId, atAddress(emails));
  return new Map([
    ...found.map(({ syncName: name, person }) => [name, person] as const),
    ...found.map(({ person }) => [person.email, person] as const),
  ]);
}

export async function peopleById(
  db: Database,
  organisationId: string,
  ids: readonly string[],
): Promise<Map<string, PersonHere>> {
  const found = await readHere(db, organisationId, hasIdOf(users.id, ids));
  return new Map(found.map(({ person }) => [person.id, person]));
}
