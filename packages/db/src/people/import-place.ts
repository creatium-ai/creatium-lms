import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { orgUnitMembers, roleAssignments } from '../schema.js';

interface Placed {
  id: string;
  /** A role across the organisation. */
  role?: string;
  unitId?: string;
}

const idsWith = (placed: readonly Placed[], what: 'role' | 'unitId'): string =>
  JSON.stringify(
    placed.filter((person) => person[what]).map((person) => ({ id: person.id, is: person[what] })),
  );

// One statement each: the rules that enrol people run once for it, not once for every person.
export async function placePeople(
  tx: Transaction,
  organisationId: string,
  placed: readonly Placed[],
): Promise<void> {
  await tx.execute(sql`
    insert into ${orgUnitMembers} (organisation_id, org_unit_id, user_id)
    select ${organisationId}::uuid, given."is", given."id"
    from jsonb_to_recordset(${idsWith(placed, 'unitId')}::jsonb) as given ("id" uuid, "is" uuid)`);
  await tx.execute(sql`
    insert into ${roleAssignments} (organisation_id, user_id, role)
    select ${organisationId}::uuid, given."id", given."is"
    from jsonb_to_recordset(${idsWith(placed, 'role')}::jsonb) as given ("id" uuid, "is" text)`);
}
