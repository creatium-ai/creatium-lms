import { IssuedWebhook, WebhookParams, WebhookSeen } from '@open-lms/contracts';
import {
  findWebhook,
  renewWebhookSecret,
  type Database,
  type WebhookRefusal,
  type WebhookRow,
} from '@open-lms/db';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { newWebhookSecret, webhookSecretOwner } from '../webhooks/message.js';
import { OLD_SECRET_MS } from '../webhooks/secrets.js';
import { webhookBox, type Webhooks } from '../webhooks/settings.js';
import { toWebhook } from '../webhooks/shown.js';

const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
/** Throws when it was refused. */
type Done = (result: WebhookRow | WebhookRefusal) => WebhookRow;

/** A new secret, shown this once. The one before it signs too for a day. */
export function registerNewSecret(
  api: Api,
  db: () => Database,
  webhooks: Webhooks,
  done: Done,
): void {
  const { now = Date.now } = webhooks;
  api.route({
    method: 'post',
    path: '/admin/webhooks/:id/secret',
    access: ACCESS,
    params: WebhookParams,
    body: WebhookSeen,
    response: IssuedWebhook,
    errors: ['not_found', 'conflict'],
    cacheControl: 'no-store',
    handler: async ({ principal, requestId, params: { id }, body: { revision } }) => {
      const box = webhookBox(webhooks);
      const { organisationId } = principal;
      const { url } = done((await findWebhook(db(), organisationId, id)) ?? 'not_found');
      const secret = newWebhookSecret();
      const row = await renewWebhookSecret(db(), actorOf(principal, requestId), policy, {
        ...{ id, revision, oldUntil: new Date(now() + OLD_SECRET_MS) },
        secret: box.seal(secret, webhookSecretOwner({ organisationId, webhookId: id, url })),
      });
      return { ...toWebhook(done(row), webhooks), secret };
    },
  });
}
