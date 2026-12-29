import { and, asc, eq, inArray } from 'drizzle-orm';
import { orgUnitMembers, orgUnits } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope, unitInScope } from '../unit-scope.js';

/**
 * The names of every unit each of these people is in, in order. Only units the scope covers: a
 * manager is not told where else their people are. No entry for someone in none.
 */
export async function teamNamesOf(
  db: Database,
  scope: UnitScope,
  userIds: readonly string[],
): Promise<Map<string, string[]>> {
  const names = new Map<string, string[]>();
  if (userIds.length === 0) {
    return names;
  }
  const { userId, orgUnitId, organisationId } = orgUnitMembers;
  // Someone can be in one unit twice: by hand and from the directory.
  const rows = await db
    .selectDistinct({ userId, id: orgUnits.id, name: orgUnits.name })
    .from(orgUnitMembers)
    .innerJoin(orgUnits, eq(orgUnits.id, orgUnitId))
    .where(
      and(
        eq(organisationId, scope.organisationId),
        inArray(userId, [...userIds]),
        unitInScope(scope, orgUnitId),
      ),
    )
    .orderBy(asc(orgUnits.name), asc(orgUnits.id));
  for (const row of rows) {
    names.set(row.userId, [...(names.get(row.userId) ?? []), row.name]);
  }
  return names;
}
