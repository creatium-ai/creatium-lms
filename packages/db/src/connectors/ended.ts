import { openOrganisation } from '../company-access.js';
import { and, eq, exists, isNotNull, isNull, notInArray, sql } from 'drizzle-orm';
import { connectorApps, connectorConnections, users } from '../schema.js';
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

/**
 * Deletes the own accounts of everyone who was deactivated or removed, with what was read from
 * them. The sealed keys are returned, to be revoked. Two servers never get the same one.
 */
export function removeEndedConnections(db: Database): Promise<EndedConnection[]> {
  const ended = db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, connectorConnections.userId), eq(users.status, 'deactivated')));
  return db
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
}

/**
 * Deletes the accounts that were connected through a ready-made app the server no longer has, once
 * none of them could be read for a week. Nothing could use or renew them any more. `available` are
 * the providers it still has one for. Gives how many were deleted.
 */
export async function removeLeftBehind(db: Database, available: readonly string[]) {
  const { organisationId, provider, lastSyncedAt, connectedAt } = connectorConnections;
  const readyMade = db
    .select({ id: connectorApps.id })
    .from(connectorApps)
    .where(
      and(
        eq(connectorApps.organisationId, organisationId),
        eq(connectorApps.provider, provider),
        isNull(connectorApps.clientId),
      ),
    );
  const gone = await db
    .delete(connectorConnections)
    .where(
      and(
        isNotNull(connectorConnections.readyMadeClientId),
        available.length > 0 ? notInArray(provider, [...available]) : undefined,
        exists(readyMade),
        sql`coalesce(${lastSyncedAt}, ${connectedAt}) < now() - make_interval(days => ${DAYS_WITHOUT_APP})`,
        openOrganisation(organisationId),
      ),
    )
    .returning({ id: connectorConnections.id });
  return gone.length;
}
