import { and, eq, ne, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { countsForEmail } from '../due-reminders/weekly.js';
import { roleAssignments, users } from '../schema.js';
import { type ReportReader } from './types.js';

export interface RoleOfPerson {
  role: string;
  /** Null: across the company. */
  unitId: string | null;
}

/** What roles give, which the API knows. Undefined for somebody who may read no progress. */
export type ReaderOf = (
  person: { userId: string; organisationId: string },
  roles: readonly RoleOfPerson[],
) => ReportReader | undefined;

/**
 * What the person may read at this moment, by the roles they hold now. Holds their account until
 * the end of the change, so nobody is deactivated in between.
 */
export async function holdReader(
  tx: Transaction,
  person: { userId: string; organisationId: string },
  readerOf: ReaderOf,
): Promise<ReportReader | undefined> {
  const [active] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, person.userId),
        eq(users.organisationId, person.organisationId),
        ne(users.status, 'deactivated'),
      ),
    )
    .for('no key update');
  return (active as typeof active | undefined) && readerOf(person, await rolesHeld(tx, person));
}

/**
 * The roles that count for an email, which goes out while nobody signs in: one from a sign-in group
 * only for a week after the last sign-in, as for the weekly email to team managers.
 */
export const rolesForEmail = (
  tx: Transaction,
  person: { userId: string; organisationId: string },
): Promise<RoleOfPerson[]> =>
  rolesHeld(tx, person, countsForEmail(roleAssignments.source, roleAssignments.signedInAt));

const rolesHeld = (
  tx: Transaction,
  { userId, organisationId }: { userId: string; organisationId: string },
  counts?: SQL,
): Promise<RoleOfPerson[]> =>
  tx
    .select({ role: roleAssignments.role, unitId: roleAssignments.orgUnitId })
    .from(roleAssignments)
    .where(
      and(
        eq(roleAssignments.userId, userId),
        eq(roleAssignments.organisationId, organisationId),
        counts,
      ),
    );
