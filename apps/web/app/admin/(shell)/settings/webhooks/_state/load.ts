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
/** Whose ids for people a webhook can have, besides its own. */
export interface IdChoices {
  tools: NonNullable<WebhookList['tools']>;
  directory: boolean;
}
export type WebhooksView =
  | { items: readonly ShownWebhook[]; needsKey: boolean; choices: IdChoices }
  | { problem: ListProblem };

async function withDeliveries(webhook: Webhook, { tools }: IdChoices): Promise<ShownWebhook> {
  const answer = await fetchWebhookDeliveries(webhook.id);
  const toolName = tools.find(({ id }) => id === webhook.toolId)?.name;
  return { webhook, deliveries: answer.ok ? answer.data.items : null, toolName };
}

export async function loadWebhooks(): Promise<WebhooksView> {
  const answer = await fetchWebhooks();
  if (!answer.ok) {
    return { problem: problemOf(answer) };
  }
  const { items, needsKey = false, tools = [], directory = false } = answer.data;
  const choices = { tools, directory };
  const shown = await Promise.all(items.map((webhook) => withDeliveries(webhook, choices)));
  return { items: shown, needsKey, choices };
}
