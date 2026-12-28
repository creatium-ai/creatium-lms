import { and, asc, eq, lte, sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { endedConnectorKeys } from '../schema.js';
import { type Database } from '../sign-in.js';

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

/** Deletes a key that was revoked, or that nobody tries any more. */
export async function dropEndedKey(db: Database, { id }: EndedKey): Promise<void> {
  await db.delete(endedConnectorKeys).where(eq(endedConnectorKeys.id, id));
}
