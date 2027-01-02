import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { connectorConnections, endedConnectorKeys } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SealedKey } from './connections.js';
import { invalidateFinishes } from './finish-marker.js';

/** Longer than a provider may take, so a second server only takes over from one that ended. */
const TURN_MINUTES = 5;
/** How often a key is tried when the fault is here, as when a server ends halfway. */
export const ENDED_KEY_TRIES = 3;

export type EndedKey = typeof endedConnectorKeys.$inferSelect;

const GOOGLE = ['google_drive', 'google_calendar'];
export const grantFamily = (provider: string) => (GOOGLE.includes(provider) ? GOOGLE : [provider]);

// A reconnect holds the matching queue rows until commit. A worker skips locked rows,
// and a worker that claimed first keeps its turn without holding a transaction over HTTP.
export async function revoking(
  tx: Transaction,
  person: { organisationId: string; userId: string },
  name: string,
) {
  const { id, organisationId, userId, provider, tries, nextTryAt } = endedConnectorKeys;
  const keys = await tx
    .select({ busy: sql<boolean>`${tries} > 0 and ${nextTryAt} > clock_timestamp()` })
    .from(endedConnectorKeys)
    .where(
      and(
        eq(organisationId, person.organisationId),
        eq(userId, person.userId),
        inArray(provider, grantFamily(name)),
      ),
    )
    .orderBy(id)
    .for('update');
  return keys.some((key) => key.busy);
}

/** Takes the key that has waited longest, for a few minutes in which no other server gets it. */
export async function takeEndedKey(db: Database): Promise<EndedKey | undefined> {
  const { id, organisationId, nextTryAt, tries } = endedConnectorKeys;
  const next = db
    .select({ id })
    .from(endedConnectorKeys)
    .where(and(lte(nextTryAt, sql`now()`), openOrganisation(organisationId)))
    .orderBy(asc(nextTryAt))
    .limit(1)
    .for('update', { skipLocked: true });
  const [taken] = await db
    .update(endedConnectorKeys)
    .set({
      tries: sql`${tries} + 1`,
      // Match JavaScript Date precision so the exact lease can be compared on return.
      nextTryAt: sql`date_trunc('milliseconds', clock_timestamp()) + make_interval(mins => ${TURN_MINUTES})`,
    })
    .where(eq(id, sql`(${next})`))
    .returning();
  return taken;
}

// The retry count can repeat after a company closes. The lease distinguishes those turns.
function sameTurn(key: EndedKey) {
  const { id, tries, nextTryAt } = endedConnectorKeys;
  return and(eq(id, key.id), eq(tries, key.tries), eq(nextTryAt, key.nextTryAt));
}

/** Return the try only if another server has not taken over since this company closed. */
export async function restoreEndedTry(db: Database, key: EndedKey): Promise<void> {
  await db
    .update(endedConnectorKeys)
    .set({ tries: key.tries - 1 })
    .where(sameTurn(key));
}

function inTurn(key: EndedKey, timeoutMs: number) {
  return and(
    sameTurn(key),
    sql`${endedConnectorKeys.nextTryAt} > clock_timestamp() + ${timeoutMs} * interval '1 millisecond'`,
  );
}

/** A slow worker must still own the key for the whole provider timeout. */
export async function holdsEndedTurn(db: Database, key: EndedKey, timeoutMs: number) {
  const { id } = endedConnectorKeys;
  const [row] = await db.select({ id }).from(endedConnectorKeys).where(inTurn(key, timeoutMs));
  return Boolean(row);
}

export async function prepareEndedRevoke(db: Database, key: EndedKey, timeoutMs: number) {
  const ready = await db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: endedConnectorKeys.id })
      .from(endedConnectorKeys)
      .where(inTurn(key, timeoutMs))
      .for('update');
    if (!owned) {
      return false;
    }
    await invalidateFinishes(tx, key, grantFamily(key.provider));
    return true;
  });
  // Waiting for marker locks may have consumed the provider's remaining time.
  return ready && (await holdsEndedTurn(db, key, timeoutMs));
}

/** A connection that could be lost by revoking this person's old token. */
export async function replacementKey(
  db: Database,
  ended: EndedKey,
  providers: string[],
): Promise<SealedKey | undefined> {
  const { organisationId, userId, provider, sealedKey, sealedWith } = connectorConnections;
  const [current] = await db
    .select({ sealedKey, sealedWith })
    .from(connectorConnections)
    .where(
      and(
        eq(organisationId, ended.organisationId),
        eq(userId, ended.userId),
        inArray(provider, providers),
      ),
    )
    .limit(1);
  return current;
}

/** Deletes a key that was revoked, or that nobody tries any more. */
export async function dropEndedKey(db: Database, key: EndedKey): Promise<void> {
  await db.delete(endedConnectorKeys).where(sameTurn(key));
}
