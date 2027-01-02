import { and, eq } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { hostOf } from '../audit-webhooks.js';
import { type SealedKey } from '../connectors/connections.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { webhooks } from '../schema.js';
import { type Database } from '../sign-in.js';
import {
  changingWebhooks,
  findWebhook,
  NEXT_REVISION,
  type WebhookRefusal,
  type WebhookRow,
} from './settings.js';

interface NewSecret {
  id: string;
  /** Of what the sender saw: nobody replaces a secret that another admin made meanwhile. */
  revision: number;
  secret: SealedKey;
  /** How long the one before it signs too. */
  oldUntil: Date;
}

const sealed = ({ sealedKey, sealedWith }: SealedKey) => ({ sealedSecret: sealedKey, sealedWith });
const oldSealed = ({ sealedKey, sealedWith }: SealedKey) => ({
  oldSealedSecret: sealedKey,
  oldSealedWith: sealedWith,
});

/** Only the last two count, so an older one stops at once. */
export const renewWebhookSecret = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { id, revision, secret, oldUntil }: NewSecret,
): Promise<WebhookRow | WebhookRefusal> =>
  changingWebhooks(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const before = await findWebhook(tx, organisationId, id);
    if (!before) {
      return 'not_found';
    }
    if (before.revision !== revision) {
      return 'changed_meanwhile';
    }
    const { sealedSecret: sealedKey, sealedWith } = before;
    const [row] = await tx
      .update(webhooks)
      .set({
        ...sealed(secret),
        ...oldSealed({ sealedKey, sealedWith }),
        oldSecretUntil: oldUntil,
        ...NEXT_REVISION,
      })
      .where(and(eq(webhooks.organisationId, organisationId), eq(webhooks.id, id)))
      .returning();
    await recordAudit(tx, actor, {
      action: 'webhook.secret_renewed',
      targetId: organisationId,
      details: { webhookHost: hostOf(row.url) },
    });
    return row;
  });

/** Of every company, to seal them again after the server's key changed. */
export const allWebhookSecrets = (db: Database): Promise<WebhookRow[]> =>
  db.select().from(webhooks);

/** Writes what was sealed again. Nothing when that, or a new secret, was written meanwhile. */
export async function resealWebhookSecret(
  db: Database,
  { id, sealedSecret, revision }: WebhookRow,
  { secret, oldSecret }: { secret?: SealedKey; oldSecret?: SealedKey },
): Promise<void> {
  const asRead = [
    eq(webhooks.id, id),
    eq(webhooks.sealedSecret, sealedSecret),
    eq(webhooks.revision, revision),
  ];
  await db
    .update(webhooks)
    .set({ ...(secret && sealed(secret)), ...(oldSecret && oldSealed(oldSecret)) })
    .where(and(...asRead));
}
