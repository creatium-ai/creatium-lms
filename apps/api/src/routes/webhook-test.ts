import { randomUUID } from 'node:crypto';
import { WEBHOOK_TEST, WebhookParams, WebhookTestResult } from '@open-lms/contracts';
import { findWebhook, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { needsNewSecret, noSuchWebhook } from '../webhooks/answer.js';
import { bodyOf, deliver, type Delivered } from '../webhooks/deliver.js';
import { type Webhooks } from '../webhooks/settings.js';

// For one company, as with the checks of its AI provider and its LTI tools.
const TESTS = { most: 10, windowMs: 60_000 };

const tooManyTests = (retryAfterMs: number) =>
  new ApiError('too_many_requests', 'Too many tests. Try again in a minute.', undefined, {
    retryAfterMs,
  });

function resultOf(sent: Delivered): WebhookTestResult {
  if ('status' in sent) {
    const { status } = sent;
    return { delivered: status >= 200 && status < 300, status, problem: null };
  }
  if (sent.problem === 'no_secret') {
    throw needsNewSecret();
  }
  return { delivered: false, status: null, problem: sent.problem };
}

/** Sends one message that says nothing, at once, also to an address that is turned off. */
export function registerWebhookTest(api: Api, db: () => Database, webhooks: Webhooks): void {
  const tests = attemptCap(TESTS);
  api.route({
    method: 'post',
    path: '/admin/webhooks/:webhookId/test',
    access: 'platform.manage',
    params: WebhookParams,
    response: WebhookTestResult,
    errors: ['conflict', 'too_many_requests'],
    handler: async ({ principal: { organisationId }, params: { webhookId }, log }) => {
      const webhook = await findWebhook(db(), organisationId, webhookId);
      if (!webhook) {
        throw noSuchWebhook();
      }
      if (!tests.take(organisationId)) {
        throw tooManyTests(tests.waitMs(organisationId));
      }
      const message = { id: randomUUID(), type: WEBHOOK_TEST, createdAt: new Date(), data: {} };
      const sent = await deliver(webhooks, webhook, { id: message.id, body: bodyOf(message) });
      log({ level: 'info', msg: 'webhook test sent', webhookId, messageId: message.id, ...sent });
      return resultOf(sent);
    },
  });
}
