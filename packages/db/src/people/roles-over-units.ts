import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { orgUnits, roleAssignments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { unitInScope, type UnitScope } from '../unit-scope.js';
import { TEAMS_SHOWN, type TeamsOfPerson } from './summary.js';

/** One role a person holds over units, with the first of those units and how many there are. */
export interface RoleOverUnits extends TeamsOfPerson {
  role: string;
}

// Once for each person, role and unit, however many sources gave it, with its place by unit name.
function rankedUnits(db: Database, scope: UnitScope, userIds: readonly string[]) {
  const given = db
    .selectDistinct({
      userId: roleAssignments.userId,
      role: roleAssignments.role,
      unitId: roleAssignments.orgUnitId,
    })
    .from(roleAssignments)
    .where(
      and(
        eq(roleAssignments.organisationId, scope.organisationId),
        inArray(roleAssignments.userId, [...userIds]),
        unitInScope(scope, roleAssignments.orgUnitId),
      ),
    )
    .as('given');
  const { userId, role } = given;
  const { id, name } = orgUnits;
  const held = sql`partition by ${userId}, ${role}`;
  return (
    db
      .select({
        userId,
        role,
        id,
        name,
        place: sql<number>`row_number() over (${held} order by ${name}, ${id})`.as('place'),
        total: sql<number>`count(*) over (${held})`.mapWith(Number).as('total'),
      })
      .from(given)
      // A role across the organisation has no unit, so the join leaves it out.
      .innerJoin(orgUnits, eq(id, given.unitId))
      .as('ranked')
  );
}

/**
 * The roles each of these people holds over units. Only units the scope covers: a manager is not
 * told which others their people manage, nor how many. No entry for someone who holds none.
 */
export async function rolesOverUnits(
  db: Database,
  scope: UnitScope,
  userIds: readonly string[],
): Promise<Map<string, RoleOverUnits[]>> {
  const held = new Map<string, RoleOverUnits[]>();
  if (userIds.length === 0) {
    return held;
  }
  const ranked = rankedUnits(db, scope, userIds);
  const rows = await db
    .select()
    .from(ranked)
    .where(lte(ranked.place, TEAMS_SHOWN))
    .orderBy(asc(ranked.userId), asc(ranked.role), asc(ranked.place));
  for (const { userId, role, id, name, total } of rows) {
    const roles = held.get(userId) ?? [];
    if (roles.at(-1)?.role !== role) {
      roles.push({ role, items: [], total });
    }
    roles.at(-1)?.items.push({ id, name });
    held.set(userId, roles);
  }
  return held;
}
