import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { connectorConnections } from '../schema.js';

interface AppChange {
  provider: string;
  /** Of the app in use from now on, and of the one before it. Null for the ready-made one. */
  clientId: string | null;
  before: string | null | undefined;
}

// Which own app a connection was made through is not kept, so another one ends them all.
function madeThroughAnother({ clientId, before }: AppChange) {
  const { readyMadeClientId } = connectorConnections;
  if (clientId === null) {
    return isNull(readyMadeClientId);
  }
  return before && before !== clientId ? undefined : isNotNull(readyMadeClientId);
}

// A token works only with the app it was made through, so these people have to connect again. They
// are told at once, not after the next read failed.
export async function endOthers(tx: Transaction, organisationId: string, change: AppChange) {
  await tx
    .update(connectorConnections)
    .set({ problem: 'key_refused', nextSyncAt: null, syncClaim: null })
    .where(
      and(
        eq(connectorConnections.organisationId, organisationId),
        eq(connectorConnections.provider, change.provider),
        isNotNull(connectorConnections.userId),
        madeThroughAnother(change),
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
