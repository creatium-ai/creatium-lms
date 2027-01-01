import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { dropTokens } from '../lti/drop-tokens.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { ltiAddons, ltiTools, webhookDeliveries, webhooks } from '../schema.js';
import { type Database } from '../sign-in.js';

/** The tool is held first, as when it is removed. What is read after that is as others left it. */
async function heldAddon(tx: Transaction, organisationId: string, toolId: string) {
  const own = and(eq(ltiTools.id, toolId), eq(ltiTools.organisationId, organisationId));
  await tx
    .select({ id: ltiTools.id })
    .from(ltiTools)
    .where(and(own, isNull(ltiTools.removedAt)))
    .for('update');
  const [addon] = await tx
    .select({ pausedAt: ltiAddons.pausedAt })
    .from(ltiAddons)
    .where(and(eq(ltiAddons.toolId, toolId), eq(ltiAddons.organisationId, organisationId)));
  return addon;
}

/** What waits to be told to it. One that is being sent at this moment may still arrive. */
async function dropMessages(tx: Transaction, toolId: string): Promise<void> {
  const own = tx.select({ id: webhooks.id }).from(webhooks).where(eq(webhooks.toolId, toolId));
  await tx
    .delete(webhookDeliveries)
    .where(and(inArray(webhookDeliveries.webhookId, own), isNull(webhookDeliveries.endedAt)));
}

export interface AddonPause {
  paused: boolean;
  /** Counts only as it is turned back on. */
  dropWaiting?: boolean;
}

/**
 * Stops an add-on, or lets it go on. Nothing of it is removed, apart from the access it holds.
 * Asked for twice, the second time changes nothing.
 */
export const setAddonPaused = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  toolId: string,
  { paused, dropWaiting }: AddonPause,
): Promise<'done' | 'not_allowed' | 'not_found'> =>
  db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const held = await heldAddon(tx, actor.organisationId, toolId);
    if (!held) {
      return 'not_found';
    }
    if ((held.pausedAt !== null) === paused) {
      return 'done';
    }
    await tx
      .update(ltiAddons)
      .set({ pausedAt: paused ? sql`now()` : null })
      .where(eq(ltiAddons.toolId, toolId));
    if (paused) {
      await dropTokens(tx, toolId);
    } else if (dropWaiting) {
      await dropMessages(tx, toolId);
    }
    const action = paused ? ('addon.paused' as const) : ('addon.resumed' as const);
    await recordAudit(tx, actor, { action, targetId: toolId, details: {} });
    return 'done';
  });
