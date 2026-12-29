import { and, desc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillWanted } from './sync.js';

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

/** The app a person signed in through: one of these two is set. */
export interface MadeThrough {
  /** The client id of the organisation's own app. */
  ownClientId: string | null;
  readyMadeClientId?: string | null;
}

/**
 * Why a new connection cannot be used with the app there is now, if it cannot. The admin may have
 * removed or changed that one while the person was at the provider.
 */
export function whyNotThrough(
  app: { clientId: string | null } | undefined,
  { ownClientId, readyMadeClientId }: MadeThrough,
): 'no_app' | 'other_app' | undefined {
  if (!app) {
    return 'no_app';
  }
  const isSame = app.clientId === null ? Boolean(readyMadeClientId) : app.clientId === ownClientId;
  return isSame ? undefined : 'other_app';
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
