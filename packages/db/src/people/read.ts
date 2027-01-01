import { and, asc, eq, exists, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { FROM_OTHER_LMS } from '../lti/from-other-lms.js';
import { hasText } from '../search-text.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { unitInScope, type UnitScope } from '../unit-scope.js';
import { holdsNoRole, holdsRole } from './role-filter.js';
import { type PeopleFilter, type PeoplePage, type PersonRecord, type RoleHeld } from './types.js';

const { orgUnitMembers, personSortName, roleAssignments, users } = schema;

type PersonRow = typeof users.$inferSelect;

export function toRecord(row: PersonRow, roles: RoleHeld[]): PersonRecord {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    status: row.status,
    // Who comes from another LMS has been here, with no sign-in of ours to go by.
    hasSignedIn: row.externalId !== null || row.source === FROM_OTHER_LMS,
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deactivatedAt: row.deactivatedAt,
    roles,
  };
}

interface HeldGrant {
  userId: string;
  role: string;
  source: string;
  assignmentId: string | null;
}

function groupRoles(
  rows: HeldGrant[],
  reviewsGrant: (role: string) => boolean,
): Map<string, RoleHeld[]> {
  const held = new Map<string, RoleHeld[]>();
  for (const { userId, role, source, assignmentId } of rows) {
    const roles = held.get(userId) ?? [];
    const last = roles.at(-1);
    const current = last?.role === role ? last : { role, sources: [] };
    current.sources.push(source);
    if (assignmentId !== null && source === 'manual' && reviewsGrant(role)) {
      current.manualGrant = assignmentId;
    }
    if (current !== last) {
      roles.push(current);
    }
    held.set(userId, roles);
  }
  return held;
}

export async function rolesOf(
  db: Database,
  organisationId: string,
  ids: string[],
  reviewsGrant?: (role: string) => boolean,
): Promise<Map<string, RoleHeld[]>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({
      userId: roleAssignments.userId,
      role: roleAssignments.role,
      source: roleAssignments.source,
      assignmentId: reviewsGrant ? roleAssignments.id : sql<null>`null`,
    })
    .from(roleAssignments)
    .where(
      and(
        eq(roleAssignments.organisationId, organisationId),
        inArray(roleAssignments.userId, ids),
        isNull(roleAssignments.orgUnitId),
      ),
    )
    .orderBy(asc(roleAssignments.role), asc(roleAssignments.source));
  return groupRoles(rows, reviewsGrant ?? (() => false));
}

// Everyone, or only people placed in a unit the scope covers. A person in no unit is in nobody's.
function personInScope(db: Database, scope: UnitScope): SQL | undefined {
  if (scope.units === 'all') {
    return undefined;
  }
  return exists(
    db
      .select({ id: orgUnitMembers.userId })
      .from(orgUnitMembers)
      .where(
        and(eq(orgUnitMembers.userId, users.id), unitInScope(scope, orgUnitMembers.orgUnitId)),
      ),
  );
}

export async function findPerson(
  db: Database,
  scope: UnitScope,
  id: string,
  hideManualGrantFor?: readonly string[],
): Promise<PersonRecord | undefined> {
  const [row] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, id),
        eq(users.organisationId, scope.organisationId),
        personInScope(db, scope),
      ),
    );
  if (!row) {
    return undefined;
  }
  const reviewsGrant = hideManualGrantFor
    ? (role: string) => !hideManualGrantFor.includes(role)
    : undefined;
  const roles = await rolesOf(db, scope.organisationId, [id], reviewsGrant);
  return toRecord(row, roles.get(id) ?? []);
}

/** The id their own sign-in carries, or null for someone who has not signed in yet. */
export async function signInIdOf(
  db: Database,
  organisationId: string,
  personId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ signInId: users.externalId })
    .from(users)
    .where(and(eq(users.id, personId), eq(users.organisationId, organisationId)));
  return row?.signInId ?? null;
}

// The scope always comes from the caller. A position only says where in it to start.
function matching(db: Database, scope: UnitScope, filter: PeopleFilter): SQL[] {
  const { organisationId } = scope;
  const conditions: SQL[] = [eq(users.organisationId, organisationId)];
  const mine = personInScope(db, scope);
  if (mine) {
    conditions.push(mine);
  }
  if (filter.status) {
    conditions.push(eq(users.status, filter.status));
  }
  if (filter.role) {
    conditions.push(holdsRole(db, scope, filter));
  }
  if (filter.noRole) {
    conditions.push(holdsNoRole(db, scope));
  }
  if (filter.search) {
    const { search } = filter;
    conditions.push(sql`(${or(hasText(users.displayName, search), hasText(users.email, search))})`);
  }
  if (filter.after) {
    const { sortName, id } = filter.after;
    conditions.push(sql`(${personSortName}, ${users.id}) > (${sortName}, ${id}::uuid)`);
  }
  return conditions;
}

// One row more than the page: it says whether another page follows.
export function peoplePageQuery(db: Database, scope: UnitScope, filter: PeopleFilter) {
  return db
    .select({ person: users, sortName: personSortName })
    .from(users)
    .where(and(...matching(db, scope, filter)))
    .orderBy(asc(personSortName), asc(users.id))
    .limit(filter.limit + 1);
}

export async function listPeople(
  db: Database,
  scope: UnitScope,
  filter: PeopleFilter,
  reviewRole?: string,
): Promise<PeoplePage> {
  const rows = await peoplePageQuery(db, scope, filter);
  const shown = rows.slice(0, filter.limit);
  const roles = await rolesOf(
    db,
    scope.organisationId,
    shown.map((row) => row.person.id),
    reviewRole === undefined ? undefined : (role) => role === reviewRole,
  );
  const last = shown.at(-1);
  return {
    people: shown.map(({ person }) => toRecord(person, roles.get(person.id) ?? [])),
    next:
      last && rows.length > filter.limit ? { sortName: last.sortName, id: last.person.id } : null,
  };
}
