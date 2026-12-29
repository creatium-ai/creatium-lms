import { and, desc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillWanted } from './sync.js';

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

/**
 * Whether the provider refused the app itself at the latest read of `these` connections. The next
 * read is planned from the last one, so the one planned last was read last. One account's own
 * trouble, or a provider that is down, says nothing about the app.
 */
export function isAppRefused(db: Database, these: SQL | undefined): SQL<boolean> {
  const { problem, lastSyncedAt, nextSyncAt, syncClaim } = connectorConnections;
  const refused = eq(problem, 'app_refused');
  const latest = db
    .select({ refused: sql`${problem} is not null` })
    .from(connectorConnections)
    .where(and(these, stillWanted(db), or(refused, and(isNull(problem), isNotNull(lastSyncedAt)))))
    // One that is being read right now still shows the read before.
    .orderBy(desc(isNull(syncClaim)), desc(nextSyncAt))
    .limit(1);
  return sql<boolean>`coalesce((${latest}), false)`;
}

/** The app was saved again, so those it was refused for are read at once and not in an hour. */
export async function readRefusedAgain(
  tx: Transaction,
  organisationId: string,
  provider: string,
): Promise<void> {
  await tx
    .update(connectorConnections)
    .set({ problem: null, nextSyncAt: sql`now()` })
    .where(
      and(
        eq(connectorConnections.organisationId, organisationId),
        eq(connectorConnections.provider, provider),
        eq(connectorConnections.problem, 'app_refused'),
        isNull(connectorConnections.syncClaim),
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
