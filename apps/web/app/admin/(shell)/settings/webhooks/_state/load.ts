import 'server-only';
import type { Webhook, WebhookDelivery, WebhookList } from '@open-lms/contracts';
import { fetchWebhookDeliveries, fetchWebhooks } from '../../../../../_api/webhooks';
import { problemOf, type ListProblem } from '../../../../_list/problem';

export interface ShownWebhook {
  webhook: Webhook;
  /** Newest first. Null when they could not be read, which hides nothing else. */
  deliveries: WebhookDelivery[] | null;
  /** The outside tool it shares its ids for people with. */
  toolName?: string;
}
export type WebhookTools = NonNullable<WebhookList['tools']>;
export type WebhooksView =
  | { items: readonly ShownWebhook[]; needsKey: boolean; tools: WebhookTools }
  | { problem: ListProblem };

async function withDeliveries(webhook: Webhook, tools: WebhookTools): Promise<ShownWebhook> {
  const answer = await fetchWebhookDeliveries(webhook.id);
  const toolName = tools.find(({ id }) => id === webhook.toolId)?.name;
  return { webhook, deliveries: answer.ok ? answer.data.items : null, toolName };
}

export async function loadWebhooks(): Promise<WebhooksView> {
  const answer = await fetchWebhooks();
  if (!answer.ok) {
    return { problem: problemOf(answer) };
  }
  const { items, needsKey = false, tools = [] } = answer.data;
  const shown = await Promise.all(items.map((webhook) => withDeliveries(webhook, tools)));
  return { items: shown, needsKey, tools };
}
