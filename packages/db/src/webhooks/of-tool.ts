import { and, eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { hostOf } from '../audit-webhooks.js';
import { type PeopleActor } from '../people/types.js';
import { webhooks } from '../schema.js';

/** The webhooks of a tool go with it: its maker is told nothing more, also not what waits. */
export async function removeWebhooksOfTool(
  tx: Transaction,
  actor: PeopleActor,
  toolId: string,
): Promise<void> {
  const { organisationId } = actor;
  const gone = await tx
    .delete(webhooks)
    .where(and(eq(webhooks.organisationId, organisationId), eq(webhooks.toolId, toolId)))
    .returning();
  for (const { url } of gone) {
    await recordAudit(tx, actor, {
      action: 'webhook.removed',
      targetId: organisationId,
      details: { webhookHost: hostOf(url) },
    });
  }
}
