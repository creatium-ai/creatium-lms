import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { hostOf } from '../audit-webhooks.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { auditEvents, webhookDeliveries as deliveries } from '../schema.js';
import { type Database } from '../sign-in.js';
import { LEASE_MINUTES, type TakenDelivery } from './send.js';
import { changingWebhooks, findWebhook, type WebhookRefusal, type WebhookRow } from './settings.js';

const TEST = 'test';
const TESTED = 'webhook.tested';
/** Tests are counted for the company, in ten minutes. The address is somebody else's server. */
const TESTS = 5;

export type WebhookDeliveryRow = typeof deliveries.$inferSelect;

/** The newest messages to one address, or nothing when the company has no such webhook. */
export async function readWebhookDeliveries(
  db: Database,
  organisationId: string,
  { id, limit }: { id: string; limit: number },
): Promise<WebhookDeliveryRow[] | undefined> {
  if (!(await findWebhook(db, organisationId, id))) {
    return undefined;
  }
  return db
    .select()
    .from(deliveries)
    .where(and(eq(deliveries.organisationId, organisationId), eq(deliveries.webhookId, id)))
    .orderBy(desc(deliveries.createdAt), desc(deliveries.id))
    .limit(limit);
}

/** Where a message goes, and what it is signed with. */
function placeOf(webhook: WebhookRow) {
  const { url, sealedSecret, sealedWith, oldSealedSecret, oldSealedWith, oldSecretUntil } = webhook;
  const until = oldSecretUntil?.toISOString() ?? null;
  return { url, sealedSecret, sealedWith, oldSealedSecret, oldSealedWith, oldSecretUntil: until };
}

/** A message that is about nobody, taken already: whoever asked for it sends it. */
export const addTestDelivery = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<TakenDelivery | WebhookRefusal> =>
  changingWebhooks(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const webhook = await findWebhook(tx, organisationId, id);
    if (!webhook) {
      return 'not_found';
    }
    const lately = and(
      eq(auditEvents.organisationId, organisationId),
      eq(auditEvents.action, TESTED),
      gt(auditEvents.createdAt, sql`now() - interval '10 minutes'`),
    );
    if ((await tx.$count(auditEvents, lately)) >= TESTS) {
      return 'too_many';
    }
    const [row] = await tx
      .insert(deliveries)
      .values({
        organisationId,
        webhookId: id,
        event: TEST,
        happenedAt: sql`now()`,
        tries: 1,
        sendAt: sql`now() + make_interval(mins => ${LEASE_MINUTES})`,
      })
      .returning();
    await recordAudit(tx, actor, {
      action: TESTED,
      targetId: organisationId,
      details: { webhookHost: hostOf(webhook.url) },
    });
    const happenedAt = row.happenedAt.toISOString();
    return { ...row, personId: null, happenedAt, ...placeOf(webhook) };
  });
