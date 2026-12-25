import { and, eq, exists, inArray, isNull, notExists, or, type SQL } from 'drizzle-orm';
import { roleAssignments, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { unitInScope, type UnitScope } from '../unit-scope.js';
import { type PeopleFilter } from './types.js';

/** A role across the organisation, or over a unit the scope covers. */
const roleInSight = (scope: UnitScope): SQL | undefined => {
  const unit = unitInScope(scope, roleAssignments.orgUnitId);
  return unit && or(isNull(roleAssignments.orgUnitId), unit);
};

/** Holds the role asked for, or one of several. */
export function holdsRole(
  db: Database,
  scope: UnitScope,
  { role = [], overUnits }: PeopleFilter,
): SQL {
  return exists(
    db
      .select({ id: roleAssignments.id })
      .from(roleAssignments)
      .where(
        and(
          eq(roleAssignments.organisationId, scope.organisationId),
          eq(roleAssignments.userId, users.id),
          inArray(roleAssignments.role, [role].flat()),
          overUnits ? roleInSight(scope) : isNull(roleAssignments.orgUnitId),
        ),
      ),
  );
}

/**
 * Holds no role the caller may see. One over a unit counts: its holder is not only a learner. One
 * out of sight does not, or a person missing from the answer would give it away.
 */
export function holdsNoRole(db: Database, scope: UnitScope): SQL {
  return notExists(
    db
      .select({ id: roleAssignments.id })
      .from(roleAssignments)
      .where(
        and(
          eq(roleAssignments.organisationId, scope.organisationId),
          eq(roleAssignments.userId, users.id),
          roleInSight(scope),
        ),
      ),
  );
}
