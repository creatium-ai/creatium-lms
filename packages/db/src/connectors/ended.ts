import { nobodyIn } from '../audit-actor.js';
import { recordAudit, type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { and, eq, exists, inArray, isNotNull, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { connectorConnections, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SealedKey } from './connections.js';

export interface EndedConnection extends SealedKey {
  organisationId: string;
  userId: string | null;
  provider: string;
  readyMadeClientId: string | null;
}

/** Long enough to put back a setting that was lost by mistake. */
export const DAYS_WITHOUT_APP = 7;

const deleteEnded = async (tx: Transaction) => {
  const ended = tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, connectorConnections.userId), eq(users.status, 'deactivated')));
  return tx
    .delete(connectorConnections)
    .where(and(exists(ended), openOrganisation(connectorConnections.organisationId)))
    .returning({
      organisationId: connectorConnections.organisationId,
      userId: connectorConnections.userId,
      provider: connectorConnections.provider,
      sealedKey: connectorConnections.sealedKey,
      sealedWith: connectorConnections.sealedWith,
      readyMadeClientId: connectorConnections.readyMadeClientId,
    });
};

/**
 * Deletes the own accounts of everyone who was deactivated or removed, with what was read from
 * them. The sealed keys are returned, to be revoked. Two servers never get the same one.
 */
export function removeEndedConnections(db: Database): Promise<EndedConnection[]> {
  return db.transaction(async (tx) => {
    const gone = await deleteEnded(tx);
    for (const { organisationId, userId, provider } of gone) {
      await recordAudit(tx, nobodyIn(organisationId), {
        action: 'person.account_disconnected',
        // Never null: the company's own connections have no person who could have left.
        targetId: userId as string,
        details: { provider },
      });
    }
    return gone;
  });
}

/**
 * Deletes the accounts that were connected through a ready-made app the server has not had for a
 * week. Nothing could use or renew them any more. `available` are the providers it has one for. The
 * week starts when the app is first missed and is forgotten when it is back. Gives how many went.
 */
export async function removeLeftBehind(db: Database, available: readonly string[]) {
  const { organisationId, provider, readyMadeClientId, appMissingSince } = connectorConnections;
  const known = [...available];
  if (known.length > 0) {
    await db
      .update(connectorConnections)
      .set({ appMissingSince: null })
      .where(and(isNotNull(appMissingSince), inArray(provider, known)));
  }
  const missing = and(
    isNotNull(readyMadeClientId),
    known.length > 0 ? notInArray(provider, known) : undefined,
    openOrganisation(organisationId),
  );
  await db
    .update(connectorConnections)
    .set({ appMissingSince: sql`now()` })
    .where(and(missing, isNull(appMissingSince)));
  const gone = await db
    .delete(connectorConnections)
    .where(
      and(missing, lt(appMissingSince, sql`now() - make_interval(days => ${DAYS_WITHOUT_APP})`)),
    )
    .returning({ id: connectorConnections.id });
  return gone.length;
}
