import { type WebhookRow } from '@open-lms/db';
import { openSecrets } from './secrets.js';
import { sendWebhook, type Sent } from './send.js';
import { type Webhooks } from './settings.js';
import { signedHeaders } from './signature.js';

/** One thing that happened, as a receiver is told. Its id stays the same on every try. */
export interface WebhookEventMessage {
  id: string;
  type: string;
  createdAt: Date;
  data: Record<string, unknown>;
}

export const bodyOf = ({ id, type, createdAt, data }: WebhookEventMessage): string =>
  JSON.stringify({ id, type, createdAt: createdAt.toISOString(), data });

/** `no_secret`: nothing was sent, as the secret cannot be opened. The admin has to make a new one. */
export type Delivered = Sent | { problem: 'no_secret' };

/** Signs a message with the secrets of this address and sends it there, once. It never throws. */
export async function deliver(
  { box, rules, resolve }: Webhooks,
  webhook: WebhookRow,
  message: Pick<WebhookEventMessage, 'id'> & { body: string },
): Promise<Delivered> {
  const sentAt = new Date();
  const secrets = openSecrets(box, webhook, sentAt);
  if (!secrets) {
    return { problem: 'no_secret' };
  }
  const { body } = message;
  const headers = signedHeaders({ ...message, sentAt }, secrets);
  return sendWebhook({ url: webhook.url, headers, body, rules, resolve });
}
