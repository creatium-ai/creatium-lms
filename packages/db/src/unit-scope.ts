import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import { orgUnitAncestors, orgUnitMembers } from './schema.js';

/**
 * What of an organisation's tree a caller may see. Every read of units or their people takes
 * one, so a query cannot be written without deciding whose eyes it runs with.
 */
export interface UnitScope {
  organisationId: string;
  /** `'all'`: every unit. Otherwise only these units and everything below them. */
  units: 'all' | readonly string[];
}

export const wholeOrganisation = (organisationId: string): UnitScope => ({
  organisationId,
  units: 'all',
});

const ancestorOf = (unitId: PgColumn | SQL) => eq(orgUnitAncestors.descendantId, unitId);

/**
 * True for a unit the scope covers. The ancestors table is read in the same statement, so a
 * unit that moves in or out of a covered unit is seen or hidden from that moment.
 */
export function unitInScope(scope: UnitScope, unitId: PgColumn | SQL): SQL | undefined {
  if (scope.units === 'all') {
    return undefined;
  }
  if (scope.units.length === 0) {
    return sql`false`;
  }
  return sql`exists (select 1 from ${orgUnitAncestors} where ${and(
    ancestorOf(unitId),
    inArray(orgUnitAncestors.ancestorId, [...scope.units]),
  )})`;
}

/** The same scope for many units at once. A person can appear more than once in a unit. */
export const peopleByUnit = (organisationId: string) => sql`(
  select ${orgUnitMembers.userId}, ${orgUnitAncestors.ancestorId}
  from ${orgUnitMembers}
  join ${orgUnitAncestors} on ${ancestorOf(orgUnitMembers.orgUnitId)}
  where ${eq(orgUnitMembers.organisationId, organisationId)})`;

/**
 * True for a person the scope covers: anyone in the organisation, or a member of a covered unit.
 * A test of existence, not a join: one person can hold two membership rows (two sources, or a
 * unit and one below it), and must still count once.
 */
export function personInScope(scope: UnitScope, userId: PgColumn | SQL): SQL | undefined {
  if (scope.units === 'all') {
    return undefined;
  }
  return sql`exists (select 1 from ${orgUnitMembers} where ${and(
    eq(orgUnitMembers.userId, userId),
    eq(orgUnitMembers.organisationId, scope.organisationId),
    unitInScope(scope, orgUnitMembers.orgUnitId),
  )})`;
}
