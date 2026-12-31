import { and, eq, exists, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Held } from './change.js';
import { rolesOf } from './read.js';

const { organisations, roleAssignments, users } = schema;

// Last-holder checks count mapped grants too, even though they cannot block recovery.
export const isActiveHolder = (person: Held, kept: readonly string[]): boolean =>
  person.row.status === 'active' &&
  person.row.externalId !== null &&
  person.roles.some((held) => kept.includes(held.role));

// A mapping can be withdrawn from every holder at once. Count only independent grants.
function holdsRole(
  tx: Transaction,
  organisationId: string,
  kept: readonly string[],
  withdrawnSource?: string,
) {
  return tx
    .select({ id: roleAssignments.id })
    .from(roleAssignments)
    .where(
      and(
        eq(roleAssignments.organisationId, organisationId),
        eq(roleAssignments.userId, users.id),
        inArray(roleAssignments.role, [...kept]),
        withdrawnSource === undefined ? undefined : ne(roleAssignments.source, withdrawnSource),
        isNull(roleAssignments.orgUnitId),
      ),
    );
}

// "No key update" still lets people, roles and audit records be added to the organisation.
export async function lockHolders(tx: Transaction, organisationId: string): Promise<void> {
  await tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(eq(organisations.id, organisationId))
    .for('no key update');
}

/**
 * The person's roles, read once no one else can be withdrawing any. Deleting a mapping takes
 * grants from people whose rows it has not locked, so what was read before this may be gone.
 */
export async function readRolesAlone(tx: Transaction, person: Held): Promise<Held> {
  const { id, organisationId } = person.row;
  await lockHolders(tx, organisationId);
  const roles = await rolesOf(tx, organisationId, [id]);
  return { ...person, roles: roles.get(id) ?? [] };
}

/** Whether nobody else who is active holds one of the kept roles. */
// Locks the organisation first: else two requests removing different holders each see the other.
export async function isLastActiveHolder(
  tx: Transaction,
  person: Held,
  kept: readonly string[],
  withdrawnSource?: string,
): Promise<boolean> {
  if (!isActiveHolder(person, kept)) {
    return false;
  }
  const { organisationId } = person.row;
  await lockHolders(tx, organisationId);
  const [other] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.organisationId, organisationId),
        ne(users.id, person.row.id),
        eq(users.status, 'active'),
        isNotNull(users.externalId),
        exists(holdsRole(tx, organisationId, kept, withdrawnSource)),
      ),
    )
    .limit(1);
  return other === undefined;
}
