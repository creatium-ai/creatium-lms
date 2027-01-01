import { randomUUID } from 'node:crypto';
import {
  NewWebhookBody,
  WEBHOOK_LIMITS,
  WebhookEventsBody,
  WebhookSeen,
  type Webhook,
  type WebhookDelivery,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';

const access = 'platform.manage';
const SECRET = 'whsec_bWFkZSB1cCBmb3IgdGhlIGJyb3dzZXIgdGVzdHM=';
const NEXT_SECRET = 'whsec_dGhlIG5leHQgb25lIG9mIHRoZSBicm93c2VyIHRlc3Q=';
/** As an address that cannot be reached. Nothing is ever sent from here. */
const NOT_REACHED = /^https:\/\/(?:10\.|127\.|192\.168\.|localhost)/;

/** The outside tools of the company, as far as this page names them. */
const TOOLS = [{ id: '5a5f0f5e-5a3c-4f0e-9f0c-3b7a5a0e7c11', name: 'Typing practice' }];

export interface MockWebhook {
  webhook: Webhook;
  deliveries: WebhookDelivery[];
}

const list = (state: State): MockWebhook[] => (state.webhooks ??= []);
const found = (state: State, id?: string) => list(state).find(({ webhook }) => webhook.id === id);
const refused = (code: 'conflict' | 'validation_failed', path: string): Answer =>
  failure(code, [{ path, message: 'Refused' }]);

function add({ state, body }: Call): Answer {
  const given = NewWebhookBody.safeParse(body);
  if (!given.success || NOT_REACHED.test(given.data.url)) {
    return refused('validation_failed', 'body.url');
  }
  const all = list(state);
  if (all.some(({ webhook }) => webhook.url === given.data.url)) {
    return refused('conflict', 'url');
  }
  if (all.length >= WEBHOOK_LIMITS.webhooks) {
    return refused('conflict', 'limit');
  }
  const createdAt = new Date().toISOString();
  const webhook = { id: randomUUID(), ...given.data, createdAt, revision: 0 };
  all.push({ webhook, deliveries: [] });
  return { status: 201, body: { ...webhook, secret: SECRET } };
}

function change({ state, body }: Call, [id]: string[]): Answer {
  const one = found(state, id);
  const given = WebhookEventsBody.safeParse(body);
  if (!one || !given.success) {
    return failure(one ? 'validation_failed' : 'not_found');
  }
  const { events, revision } = given.data;
  if (one.webhook.revision !== revision) {
    return refused('conflict', 'revision');
  }
  one.webhook = { ...one.webhook, events, revision: revision + 1 };
  return { status: 200, body: one.webhook };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function renew({ state, body }: Call, [id]: string[]): Answer {
  const one = found(state, id);
  const given = WebhookSeen.safeParse(body);
  if (!one || !given.success) {
    return failure(one ? 'validation_failed' : 'not_found');
  }
  const { revision } = given.data;
  if (one.webhook.revision !== revision) {
    return refused('conflict', 'revision');
  }
  const oldSecretUntil = new Date(Date.now() + DAY_MS).toISOString();
  one.webhook = { ...one.webhook, revision: revision + 1, oldSecretUntil };
  return { status: 200, body: { ...one.webhook, secret: NEXT_SECRET } };
}

function remove({ state }: Call, [id]: string[]): Answer {
  const one = found(state, id);
  state.webhooks = list(state).filter((other) => other !== one);
  return one ? { status: 204, body: null } : failure('not_found');
}

/** A test arrives, unless the address says that it is down. */
function test({ state }: Call, [id]: string[]): Answer {
  const one = found(state, id);
  if (!one) {
    return failure('not_found');
  }
  const isDown = one.webhook.url.includes('down');
  const delivery: WebhookDelivery = {
    ...{ id: randomUUID(), event: 'test', courseTitle: null, tries: 1, nextTryAt: null },
    ...{ state: isDown ? 'failed' : 'sent', failure: isDown ? 'REFUSED' : null },
    ...{ httpStatus: isDown ? 503 : 200, happenedAt: new Date().toISOString() },
  };
  one.deliveries.unshift(delivery);
  return { status: 200, body: delivery };
}

const ONE = /^\/admin\/webhooks\/([^/]+)$/;

export const WEBHOOK_ROUTES: Route[] = [
  {
    method: 'GET',
    pattern: /^\/admin\/webhooks$/,
    access,
    run: ({ state }) => ({
      status: 200,
      body: { items: list(state).map(({ webhook }) => webhook), tools: TOOLS, directory: true },
    }),
  },
  { method: 'POST', pattern: /^\/admin\/webhooks$/, access, run: add },
  { method: 'PUT', pattern: ONE, access, run: change },
  { method: 'DELETE', pattern: ONE, access, run: remove },
  { method: 'POST', pattern: /^\/admin\/webhooks\/([^/]+)\/secret$/, access, run: renew },
  { method: 'POST', pattern: /^\/admin\/webhooks\/([^/]+)\/test$/, access, run: test },
  {
    method: 'GET',
    pattern: /^\/admin\/webhooks\/([^/]+)\/deliveries$/,
    access,
    run: ({ state }, [id]) => {
      const one = found(state, id);
      return one ? { status: 200, body: { items: one.deliveries } } : failure('not_found');
    },
  },
];
