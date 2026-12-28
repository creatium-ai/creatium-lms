import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { connectorConnections, endedConnectorKeys } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SealedKey } from './connections.js';

/** Longer than a provider may take, so a second server only takes over from one that ended. */
const TURN_MINUTES = 5;
/** How often a key is tried when the fault is here, as when a server ends halfway. */
export const ENDED_KEY_TRIES = 3;

export type EndedKey = typeof endedConnectorKeys.$inferSelect;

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
      nextTryAt: sql`now() + make_interval(mins => ${TURN_MINUTES})`,
    })
    .where(eq(id, sql`(${next})`))
    .returning();
  return taken;
}

/** Return the try only if another server has not taken over since this company closed. */
export async function restoreEndedTry(db: Database, { id, tries }: EndedKey): Promise<void> {
  await db
    .update(endedConnectorKeys)
    .set({ tries: tries - 1 })
    .where(and(eq(endedConnectorKeys.id, id), eq(endedConnectorKeys.tries, tries)));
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
export async function dropEndedKey(db: Database, { id }: EndedKey): Promise<void> {
  await db.delete(endedConnectorKeys).where(eq(endedConnectorKeys.id, id));
}
