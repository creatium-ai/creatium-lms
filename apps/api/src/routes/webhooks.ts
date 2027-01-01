import { randomUUID } from 'node:crypto';
import {
  AddWebhookBody,
  ChangeWebhookBody,
  MAX_WEBHOOKS,
  Webhook,
  WebhookList,
  WebhookParams,
  WebhookSeen,
  WebhookWithSecret,
} from '@open-lms/contracts';
import {
  addWebhook,
  changeWebhook,
  findWebhook,
  listWebhooks,
  removeWebhook,
  renewWebhookSecret,
  type Database,
  type SeenWebhook,
  type WebhookChanges,
  type WebhookRow,
} from '@open-lms/db';
import { z } from 'zod';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { mayBeSentTo } from '../webhooks/address.js';
import {
  addressRefused,
  changedMeanwhile,
  needsNewSecret,
  noSuchWebhook,
  rowOr,
  toWebhook,
} from '../webhooks/answer.js';
import { sealedAgain, sealSecret } from '../webhooks/secrets.js';
import { type Webhooks } from '../webhooks/settings.js';
import { newWebhookSecret } from '../webhooks/signature.js';
import { registerWebhookTest } from './webhook-test.js';

const WEBHOOKS = '/admin/webhooks';
const WEBHOOK = `${WEBHOOKS}/:webhookId`;
// Whoever may change the company's settings.
const access = 'platform.manage';
const rules = peoplePolicy(access);

function checkAddress(webhooks: Webhooks, url: string): void {
  if (!mayBeSentTo(url, webhooks.rules)) {
    throw addressRefused();
  }
}

/** What is stored, if that is still what the sender saw. A secret is sealed to what is in it. */
async function storedAsSeen(
  db: Database,
  organisationId: string,
  { id, revision }: SeenWebhook,
): Promise<WebhookRow> {
  const webhook = await findWebhook(db, organisationId, id);
  if (!webhook) {
    throw noSuchWebhook();
  }
  if (webhook.revision !== revision) {
    throw changedMeanwhile();
  }
  return webhook;
}

function registerAdding(api: Api, db: () => Database, webhooks: Webhooks): void {
  api.route({
    method: 'post',
    path: WEBHOOKS,
    access,
    body: AddWebhookBody,
    response: WebhookWithSecret,
    status: 201,
    cacheControl: 'no-store',
    handler: async ({ principal, requestId, body, log }) => {
      checkAddress(webhooks, body.url);
      const { box } = webhooks;
      const { organisationId } = principal;
      const id = randomUUID();
      const secret = newWebhookSecret();
      const sealed = sealSecret(box, { organisationId, id, url: body.url }, secret);
      const values = { id, ...body, ...sealed, limit: MAX_WEBHOOKS };
      const added = rowOr(await addWebhook(db(), actorOf(principal, requestId), rules, values));
      log({ level: 'info', msg: 'webhook added', webhookId: id });
      return { ...toWebhook(box, added), secret };
    },
  });
}

/** A secret is sealed to its address, so another address needs it sealed again. */
function movedTo(webhooks: Webhooks, stored: WebhookRow, url: string): WebhookChanges['moved'] {
  const sealed = sealedAgain(webhooks.box, stored, { url, now: new Date() });
  if (!sealed) {
    throw needsNewSecret();
  }
  return { url, ...sealed };
}

function registerChanging(api: Api, db: () => Database, webhooks: Webhooks): void {
  api.route({
    method: 'patch',
    path: WEBHOOK,
    access,
    params: WebhookParams,
    body: ChangeWebhookBody,
    response: Webhook,
    handler: async ({ principal, requestId, params, body, log }) => {
      const { url, revision, ...changes } = body;
      const id = params.webhookId;
      const seen = { id, revision };
      const stored = await storedAsSeen(db(), principal.organisationId, seen);
      let moved: WebhookChanges['moved'];
      if (url !== undefined && url !== stored.url) {
        checkAddress(webhooks, url);
        moved = movedTo(webhooks, stored, url);
      }
      const actor = actorOf(principal, requestId);
      const changed = rowOr(await changeWebhook(db(), actor, rules, seen, { ...changes, moved }));
      log({ level: 'info', msg: 'webhook changed', webhookId: id, isOn: changed.isOn });
      return toWebhook(webhooks.box, changed);
    },
  });
}

function registerRenewing(api: Api, db: () => Database, { box }: Webhooks): void {
  /** The secret before it goes on signing for a day, so that the receiver can be changed. */
  api.route({
    method: 'post',
    path: `${WEBHOOK}/secret`,
    access,
    params: WebhookParams,
    body: WebhookSeen,
    response: WebhookWithSecret,
    cacheControl: 'no-store',
    handler: async ({ principal, requestId, params, body, log }) => {
      const seen = { id: params.webhookId, revision: body.revision };
      const stored = await storedAsSeen(db(), principal.organisationId, seen);
      const secret = newWebhookSecret();
      const sealed = sealSecret(box, stored, secret);
      const actor = actorOf(principal, requestId);
      const renewed = rowOr(await renewWebhookSecret(db(), actor, rules, seen, sealed));
      log({ level: 'info', msg: 'webhook secret renewed', webhookId: stored.id });
      return { ...toWebhook(box, renewed), secret };
    },
  });
}

function registerListAndRemoving(api: Api, db: () => Database, { box }: Webhooks): void {
  api.route({
    method: 'get',
    path: WEBHOOKS,
    access,
    response: WebhookList,
    handler: async ({ principal }) => ({
      items: (await listWebhooks(db(), principal.organisationId)).map((row) => toWebhook(box, row)),
    }),
  });

  api.route({
    method: 'delete',
    path: WEBHOOK,
    access,
    params: WebhookParams,
    response: z.null(),
    status: 204,
    handler: async ({ principal, requestId, params: { webhookId }, log }) => {
      rowOr(await removeWebhook(db(), actorOf(principal, requestId), rules, webhookId));
      log({ level: 'info', msg: 'webhook removed', webhookId });
      return null;
    },
  });
}

/** The addresses of a company's own systems that are told what happens in the LMS. */
export function registerWebhookRoutes(api: Api, db: () => Database, webhooks: Webhooks): void {
  registerListAndRemoving(api, db, webhooks);
  registerAdding(api, db, webhooks);
  registerChanging(api, db, webhooks);
  registerRenewing(api, db, webhooks);
  registerWebhookTest(api, db, webhooks);
}
