import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { connectorConnections } from '../schema.js';

// A token works only with the app it was made through, so these people have to connect again. They
// are told at once, not after the next read failed.
export async function endOthers(
  tx: Transaction,
  organisationId: string,
  { provider, clientId }: { provider: string; clientId: string | null },
) {
  const { readyMadeClientId } = connectorConnections;
  await tx
    .update(connectorConnections)
    .set({ problem: 'key_refused', nextSyncAt: null, syncClaim: null })
    .where(
      and(
        eq(connectorConnections.organisationId, organisationId),
        eq(connectorConnections.provider, provider),
        isNotNull(connectorConnections.userId),
        clientId === null ? isNull(readyMadeClientId) : isNotNull(readyMadeClientId),
      ),
    );
}

/** Deletes everyone's own connection made through an app, and gives how many people had one. */
export async function endAll(
  tx: Transaction,
  organisationId: string,
  provider: string,
): Promise<number> {
  const ended = await tx
    .delete(connectorConnections)
    .where(
      and(
        eq(connectorConnections.organisationId, organisationId),
        eq(connectorConnections.provider, provider),
        isNotNull(connectorConnections.userId),
      ),
    )
    .returning({ id: connectorConnections.id });
  return ended.length;
}
