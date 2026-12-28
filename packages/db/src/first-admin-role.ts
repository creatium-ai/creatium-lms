import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { nobodyIn } from './audit-actor.js';
import { recordAudit, type Transaction } from './audit.js';
import { insertRole } from './people/roles.js';
import { organisations, roleAssignments, users } from './schema.js';

export const BOOTSTRAP_SOURCE = 'bootstrap';

export interface Holder {
  id: string;
  organisationId: string;
}

const openOrganisations = (tx: Transaction) =>
  tx.select({ id: organisations.id }).from(organisations).where(isNull(organisations.closedAt));

/** Takes back the role an earlier call gave to anyone else, each on record in their own company. */
async function takeRoleBack(tx: Transaction, holder: Holder, role: string): Promise<void> {
  const taken = await tx
    .delete(roleAssignments)
    .where(
      and(
        inArray(roleAssignments.organisationId, openOrganisations(tx)),
        eq(roleAssignments.source, BOOTSTRAP_SOURCE),
        eq(roleAssignments.role, role),
        ne(roleAssignments.userId, holder.id),
      ),
    )
    .returning({ id: roleAssignments.userId, organisationId: roleAssignments.organisationId });
  for (const { id, organisationId } of taken) {
    const event = { action: 'role.removed', targetId: id, details: { role } } as const;
    await recordAudit(tx, nobodyIn(organisationId), event);
  }
}

/** Removes whom an earlier call made for a mistyped address. */
async function removeMistyped(tx: Transaction, holder: Holder): Promise<void> {
  const removed = await tx
    .delete(users)
    .where(
      and(
        inArray(users.organisationId, openOrganisations(tx)),
        eq(users.source, BOOTSTRAP_SOURCE),
        isNull(users.externalId),
        ne(users.id, holder.id),
      ),
    )
    .returning({ id: users.id, organisationId: users.organisationId });
  for (const { id, organisationId } of removed) {
    const event = { action: 'person.removed', targetId: id, details: {} } as const;
    await recordAudit(tx, nobodyIn(organisationId), event);
  }
}

/** Gives the holder the role, and undoes what an earlier call did for another address. */
export async function moveRoleTo(tx: Transaction, holder: Holder, role: string): Promise<void> {
  // The roles first: they would go with a person, and leave no record.
  await takeRoleBack(tx, holder, role);
  await removeMistyped(tx, holder);
  const system = nobodyIn(holder.organisationId);
  const grant = { userId: holder.id, role, source: BOOTSTRAP_SOURCE };
  if (await insertRole(tx, system, grant)) {
    await recordAudit(tx, system, { action: 'role.given', targetId: holder.id, details: { role } });
  }
}
