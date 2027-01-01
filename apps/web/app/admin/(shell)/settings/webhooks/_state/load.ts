import 'server-only';
import type { Webhook, WebhookDelivery } from '@open-lms/contracts';
import { fetchWebhookDeliveries, fetchWebhooks } from '../../../../../_api/webhooks';
import { problemOf, type ListProblem } from '../../../../_list/problem';

export interface ShownWebhook {
  webhook: Webhook;
  /** Newest first. Null when they could not be read, which hides nothing else. */
  deliveries: WebhookDelivery[] | null;
}
export type WebhooksView =
  { items: readonly ShownWebhook[]; needsKey: boolean } | { problem: ListProblem };

async function withDeliveries(webhook: Webhook): Promise<ShownWebhook> {
  const answer = await fetchWebhookDeliveries(webhook.id);
  return { webhook, deliveries: answer.ok ? answer.data.items : null };
}

export async function loadWebhooks(): Promise<WebhooksView> {
  const answer = await fetchWebhooks();
  if (!answer.ok) {
    return { problem: problemOf(answer) };
  }
  const { items, needsKey = false } = answer.data;
  return { items: await Promise.all(items.map(withDeliveries)), needsKey };
}
