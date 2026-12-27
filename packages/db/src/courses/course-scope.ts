import { and, eq, sql, type SQL } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import { enrolments, groupMembers } from '../schema.js';
import { personInScope, unitInScope, type UnitScope } from '../unit-scope.js';

/**
 * True for a course the scope covers: any course, or for someone who reads only some units, one
 * that a person in them is or was enrolled in. The title of any other course is not theirs to see.
 */
export function courseInScope(scope: UnitScope, courseId: PgColumn): SQL | undefined {
  if (scope.units === 'all') {
    return undefined;
  }
  return sql`exists (select 1 from ${enrolments} where ${and(
    eq(enrolments.courseId, courseId),
    eq(enrolments.organisationId, scope.organisationId),
    personInScope(scope, enrolments.userId),
  )})`;
}

/**
 * Whose enrolments: everyone's the scope covers, or those of one unit and the units below it. The
 * unit narrows the scope and never widens it: one that has left the scope has nobody in it. For a
 * read of `enrolments`.
 */
export function enrolledIn(scope: UnitScope, unitId?: string): SQL | undefined {
  if (unitId === undefined) {
    return personInScope(scope, enrolments.userId);
  }
  const { organisationId } = scope;
  return and(
    personInScope({ organisationId, units: [unitId] }, enrolments.userId),
    unitInScope(scope, sql`${unitId}::uuid`),
  );
}

/** One team with the teams below it, one group, or neither. */
export interface Among {
  unitId?: string;
  groupId?: string;
}

const inGroup = ({ organisationId }: UnitScope, groupId: string): SQL =>
  sql`exists (select 1 from ${groupMembers} where ${and(
    eq(groupMembers.groupId, groupId),
    eq(groupMembers.userId, enrolments.userId),
    eq(groupMembers.organisationId, organisationId),
  )})`;

/** `enrolledIn`, and with a group only the people in it: those of them the scope covers. */
export const enrolledAmong = (scope: UnitScope, { unitId, groupId }: Among): SQL | undefined =>
  and(enrolledIn(scope, unitId), groupId === undefined ? undefined : inGroup(scope, groupId));
