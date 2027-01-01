import { randomUUID } from 'node:crypto';
import {
  IssuedWebhook,
  NewWebhookBody,
  Webhook,
  WEBHOOK_EVENTS,
  WEBHOOK_LIMITS,
  WebhookDeliveries,
  WebhookDelivery,
  WebhookEventsBody,
  WebhookFailure,
  WebhookList,
  WebhookParams,
} from '@open-lms/contracts';
import { z } from 'zod';
import {
  addTestDelivery,
  addWebhook,
  changeWebhookEvents,
  listWebhooks,
  readWebhookDeliveries,
  removeWebhook,
  type Database,
  type WebhookDeliveryRow,
  type WebhookRefusal,
  type WebhookRow,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { type Api } from '../http/route.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { newWebhookSecret, webhookSecretOwner } from '../webhooks/message.js';
import { webhookPost } from '../webhooks/post.js';
import { deliver } from '../webhooks/send.js';
import { checkedWebhookUrl, webhookBox, type Webhooks } from '../webhooks/settings.js';

const PATH = '/admin/webhooks';
const ONE = `${PATH}/:id` as const;
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
type GetDb = () => Database;

const conflict = (path: string, message: string) =>
  new ApiError('conflict', message, [{ path, message }]);
const noSuchWebhook = () => new ApiError('not_found', 'There is no such webhook');

const REFUSALS: Record<WebhookRefusal, () => ApiError> = {
  not_allowed: () => refusalOf('not_allowed'),
  not_found: noSuchWebhook,
  already_there: () => conflict('url', 'This address is already in the list'),
  too_many: () =>
    conflict('limit', `A company can have ${WEBHOOK_LIMITS.webhooks} webhooks at most`),
  changed_meanwhile: () => changedMeanwhile('this webhook', ['events']),
};

function done<T>(result: T | WebhookRefusal): T {
  if (typeof result === 'string' && result in REFUSALS) {
    throw REFUSALS[result as WebhookRefusal]();
  }
  return result as T;
}

/** Each event once, in the one order there is, so that two saves of the same are the same. */
const inOrder = (events: readonly string[]) =>
  WEBHOOK_EVENTS.filter((event) => events.includes(event));

function toWebhook(row: WebhookRow, box?: SecretBox): Webhook {
  return {
    id: row.id,
    url: row.url,
    events: inOrder(row.events),
    createdAt: row.createdAt.toISOString(),
    ...(box && !box.knows(row) && { secretLost: true as const }),
  };
}

function toDelivery(row: WebhookDeliveryRow): WebhookDelivery {
  return {
    id: row.id,
    event: WebhookDelivery.shape.event.parse(row.event),
    courseTitle: row.courseTitle,
    state: row.state,
    tries: row.tries,
    httpStatus: row.httpStatus,
    failure: WebhookFailure.safeParse(row.failure).data ?? null,
    happenedAt: row.happenedAt.toISOString(),
    nextTryAt: row.state === 'waiting' ? row.sendAt.toISOString() : null,
  };
}

function registerAdd(api: Api, db: GetDb, webhooks: Webhooks): void {
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    body: NewWebhookBody,
    response: IssuedWebhook,
    status: 201,
    errors: ['conflict'],
    cacheControl: 'no-store',
    handler: async ({ principal, requestId, body }) => {
      const box = webhookBox(webhooks);
      const url = await checkedWebhookUrl(body.url, webhooks.resolve);
      const id = randomUUID();
      const secret = newWebhookSecret();
      const { organisationId } = principal;
      const owner = webhookSecretOwner({ organisationId, webhookId: id, url });
      const row = await addWebhook(db(), actorOf(principal, requestId), policy, {
        ...{ id, url, events: inOrder(body.events) },
        ...{ secret: box.seal(secret, owner), limit: WEBHOOK_LIMITS.webhooks },
      });
      return { ...toWebhook(done(row)), secret };
    },
  });
}

function registerChange(api: Api, db: GetDb, { box }: Webhooks): void {
  api.route({
    method: 'put',
    path: ONE,
    access: ACCESS,
    params: WebhookParams,
    body: WebhookEventsBody,
    response: Webhook,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { id }, body }) => {
      const edit = { id, events: inOrder(body.events), was: inOrder(body.was) };
      const actor = actorOf(principal, requestId);
      return toWebhook(done(await changeWebhookEvents(db(), actor, policy, edit)), box);
    },
  });
}

function registerRemove(api: Api, db: GetDb): void {
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: WebhookParams,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params: { id } }) => {
      done(await removeWebhook(db(), actorOf(principal, requestId), policy, id));
      return null;
    },
  });
}

/** Sent at once, while the admin waits, and never tried again. */
function registerTest(api: Api, db: GetDb, webhooks: Webhooks): void {
  const { post = webhookPost() } = webhooks;
  api.route({
    method: 'post',
    path: `${ONE}/test`,
    access: ACCESS,
    params: WebhookParams,
    response: WebhookDelivery,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { id } }) => {
      const box = webhookBox(webhooks);
      const actor = actorOf(principal, requestId);
      const taken = await addTestDelivery(db(), actor, policy, id);
      if (taken === 'too_many') {
        throw conflict('tests', 'Wait a few minutes before you send another test');
      }
      const { row } = await deliver({ db: db(), box, post }, done(taken));
      if (!row) {
        // It was removed while its test was on the way.
        throw noSuchWebhook();
      }
      return toDelivery(row);
    },
  });
}

function registerReads(api: Api, db: GetDb, { box }: Webhooks): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: WebhookList,
    handler: async ({ principal }) => ({
      items: (await listWebhooks(db(), principal.organisationId)).map((row) => toWebhook(row, box)),
      ...(!box && { needsKey: true as const }),
    }),
  });
  api.route({
    method: 'get',
    path: `${ONE}/deliveries`,
    access: ACCESS,
    params: WebhookParams,
    response: WebhookDeliveries,
    errors: ['not_found'],
    handler: async ({ principal, params: { id } }) => {
      const asked = { id, limit: WEBHOOK_LIMITS.deliveries };
      const rows = await readWebhookDeliveries(db(), principal.organisationId, asked);
      if (!rows) {
        throw noSuchWebhook();
      }
      return { items: rows.map(toDelivery) };
    },
  });
}

/** Addresses of other systems that are told what happens here. None until an admin adds one. */
export function registerWebhookRoutes(api: Api, db: GetDb, webhooks: Webhooks): void {
  registerReads(api, db, webhooks);
  registerAdd(api, db, webhooks);
  registerChange(api, db, webhooks);
  registerRemove(api, db);
  registerTest(api, db, webhooks);
}
