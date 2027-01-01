import { eq, sql } from 'drizzle-orm';
import { type PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { recordAudit, type Transaction } from '../audit.js';
import { changeInTurn } from '../change-in-turn.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { webhookEndpoints } from '../schema.js';
import { type Database } from '../sign-in.js';
import { hostOf, onOrOff, partsChanged, recordOf } from './parts.js';
import { findWebhook, oneOfCompany } from './read.js';
import {
  type NewWebhook,
  type NewWebhookSecret,
  type SeenWebhook,
  type WebhookChanges,
  type WebhookOutcome,
  type WebhookRefusal,
  type WebhookRefused,
  type WebhookRow,
} from './types.js';

const refused = (reason: WebhookRefusal): WebhookRefused => ({ ok: false, refused: reason });

const inTurn = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  change: (tx: Transaction) => Promise<WebhookOutcome>,
): Promise<WebhookOutcome> => changeInTurn(db, actor, policy, 'webhooks', change);

/** Adds an address. Its id is made by the caller, who seals the secret for it. */
export const addWebhook = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { limit, ...values }: NewWebhook,
): Promise<WebhookOutcome> =>
  inTurn(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const own = eq(webhookEndpoints.organisationId, organisationId);
    if ((await tx.$count(webhookEndpoints, own)) >= limit) {
      return refused('too_many');
    }
    const [webhook] = await tx
      .insert(webhookEndpoints)
      .values({ ...values, organisationId })
      .returning();
    const nameAndEmail = onOrOff(webhook.withNameAndEmail);
    await recordAudit(tx, actor, {
      action: 'webhook.added',
      targetId: webhook.id,
      details: { webhookHost: hostOf(webhook.url), nameAndEmail },
    });
    return { ok: true, webhook };
  });

/** The address as its sender saw it, or why it is not to be changed. */
async function asSeen(
  tx: Transaction,
  organisationId: string,
  { id, revision }: SeenWebhook,
): Promise<WebhookOutcome> {
  const webhook = await findWebhook(tx, organisationId, id);
  if (!webhook) {
    return refused('not_found');
  }
  return webhook.revision === revision ? { ok: true, webhook } : refused('changed');
}

async function write(
  tx: Transaction,
  before: WebhookRow,
  values: PgUpdateSetSource<typeof webhookEndpoints>,
): Promise<WebhookRow> {
  const [after] = await tx
    .update(webhookEndpoints)
    .set({ ...values, revision: before.revision + 1 })
    .where(oneOfCompany(before.organisationId, before.id))
    .returning();
  return after;
}

/** Changes an address as its sender saw it. Asking for what is there already is no change. */
export const changeWebhook = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  seen: SeenWebhook,
  changes: WebhookChanges,
): Promise<WebhookOutcome> =>
  inTurn(db, actor, policy, async (tx) => {
    const held = await asSeen(tx, actor.organisationId, seen);
    if (!held.ok) {
      return held;
    }
    const before = held.webhook;
    const changed = partsChanged(before, changes);
    if (changed.length === 0) {
      return held;
    }
    const { moved, events, withNameAndEmail, isOn } = changes;
    const webhook = await write(tx, before, { ...moved, events, withNameAndEmail, isOn });
    await recordAudit(tx, actor, {
      action: 'webhook.changed',
      targetId: before.id,
      details: recordOf(before, webhook, changed),
    });
    return { ok: true, webhook };
  });

/** Signs with a new secret from now on, and for a day with the one before it too. */
export const renewWebhookSecret = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  seen: SeenWebhook,
  { sealedSecret, sealedWith }: NewWebhookSecret,
): Promise<WebhookOutcome> =>
  inTurn(db, actor, policy, async (tx) => {
    const held = await asSeen(tx, actor.organisationId, seen);
    if (!held.ok) {
      return held;
    }
    const before = held.webhook;
    const webhook = await write(tx, before, {
      sealedSecret,
      sealedWith,
      oldSealedSecret: before.sealedSecret,
      oldSealedWith: before.sealedWith,
      oldSecretUntil: sql`now() + interval '24 hours'`,
    });
    await recordAudit(tx, actor, {
      action: 'webhook.secret_renewed',
      targetId: before.id,
      details: { webhookHost: hostOf(before.url) },
    });
    return { ok: true, webhook };
  });

/** Takes an address away for good, with its secret. Answers what it was. */
export const removeWebhook = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<WebhookOutcome> =>
  inTurn(db, actor, policy, async (tx) => {
    const [webhook] = await tx
      .delete(webhookEndpoints)
      .where(oneOfCompany(actor.organisationId, id))
      .returning();
    if (!webhook) {
      return refused('not_found');
    }
    await recordAudit(tx, actor, {
      action: 'webhook.removed',
      targetId: id,
      details: { webhookHost: hostOf(webhook.url) },
    });
    return { ok: true, webhook };
  });
