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

/**
 * Deletes the own account of one person who was deactivated or removed, with what was read from it.
 * The sealed key is returned, to be revoked. One at a time, as a key that is returned is kept
 * nowhere else: a server that stops loses one at most. Two servers never get the same one.
 */
export async function removeEndedConnection(db: Database): Promise<EndedConnection | undefined> {
  const ended = db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, connectorConnections.userId), eq(users.status, 'deactivated')));
  const next = db
    .select({ id: connectorConnections.id })
    .from(connectorConnections)
    .where(and(exists(ended), openOrganisation(connectorConnections.organisationId)))
    .limit(1)
    .for('update', { skipLocked: true });
  const [removed] = await db
    .delete(connectorConnections)
    .where(eq(connectorConnections.id, sql`(${next})`))
    .returning({
      organisationId: connectorConnections.organisationId,
      userId: connectorConnections.userId,
      provider: connectorConnections.provider,
      sealedKey: connectorConnections.sealedKey,
      sealedWith: connectorConnections.sealedWith,
      readyMadeClientId: connectorConnections.readyMadeClientId,
    });
  return removed;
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
