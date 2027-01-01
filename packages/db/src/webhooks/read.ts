import { and, asc, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { webhookEndpoints } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type WebhookRow, type WebhookSecrets } from './types.js';

export const oneOfCompany = (organisationId: string, id: string) =>
  and(eq(webhookEndpoints.organisationId, organisationId), eq(webhookEndpoints.id, id));

export const listWebhooks = (db: Database, organisationId: string): Promise<WebhookRow[]> =>
  db
    .select()
    .from(webhookEndpoints)
    .where(eq(webhookEndpoints.organisationId, organisationId))
    .orderBy(asc(webhookEndpoints.createdAt), asc(webhookEndpoints.id));

export async function findWebhook(
  db: Database | Transaction,
  organisationId: string,
  id: string,
): Promise<WebhookRow | undefined> {
  const [webhook] = await db
    .select()
    .from(webhookEndpoints)
    .where(oneOfCompany(organisationId, id));
  return webhook;
}

/** Every address on the install, for sealing its secret again when the install key changes. */
export const allWebhooks = (db: Database): Promise<WebhookRow[]> =>
  db.select().from(webhookEndpoints).where(openOrganisation(webhookEndpoints.organisationId));

/** Stores the same secrets sealed again, unless they were replaced meanwhile. */
export async function resealWebhook(
  db: Database,
  before: WebhookRow,
  sealed: WebhookSecrets,
): Promise<void> {
  const { sealedSecret, sealedWith, oldSealedSecret, oldSealedWith, oldSecretUntil } = sealed;
  await db
    .update(webhookEndpoints)
    .set({
      ...{ sealedSecret, sealedWith, oldSealedSecret, oldSealedWith, oldSecretUntil },
      // Nobody changed anything an admin could see.
      updatedAt: before.updatedAt,
    })
    .where(
      and(
        eq(webhookEndpoints.id, before.id),
        eq(webhookEndpoints.sealedSecret, before.sealedSecret),
        openOrganisation(webhookEndpoints.organisationId),
      ),
    );
}
