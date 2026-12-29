import {
  and,
  eq,
  exists,
  gt,
  isNotNull,
  isNull,
  lte,
  notExists,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Transaction } from '../audit.js';
import { connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillWanted, SYNC_EVERY_MINUTES } from './sync.js';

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
 * Whether the provider refused the app itself for any of `these` connections, and nobody at the
 * company could be read through it since. A refused one is planned a fixed time after it failed,
 * which gives when that was. One that is due again or being read keeps its failure until it is read.
 */
export function isAppRefused(db: Database, these: SQL | undefined): SQL<boolean> {
  const { organisationId, provider, problem, nextSyncAt, syncClaim } = connectorConnections;
  const other = alias(connectorConnections, 'other');
  const failedAt = sql`${nextSyncAt} - make_interval(mins => ${SYNC_EVERY_MINUTES})`;
  const readSince = db
    .select({ id: other.id })
    .from(other)
    .where(
      and(
        eq(other.organisationId, organisationId),
        eq(other.provider, provider),
        isNotNull(other.userId),
        gt(other.lastSyncedAt, failedAt),
      ),
    );
  const isWaiting = or(isNotNull(syncClaim), lte(nextSyncAt, sql`now()`));
  const refused = db
    .select({ id: connectorConnections.id })
    .from(connectorConnections)
    .where(
      and(these, eq(problem, 'app_refused'), stillWanted(db), or(isWaiting, notExists(readSince))),
    );
  return sql<boolean>`${exists(refused)}`;
}

/** The app was saved again, so those it was refused for are read at once and not in an hour. */
export async function readRefusedAgain(
  tx: Transaction,
  organisationId: string,
  provider: string,
): Promise<void> {
  await tx
    .update(connectorConnections)
    .set({ nextSyncAt: sql`now()` })
    .where(
      and(
        eq(connectorConnections.organisationId, organisationId),
        eq(connectorConnections.provider, provider),
        eq(connectorConnections.problem, 'app_refused'),
        // One that is being read now sees by itself that the app is newer.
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
