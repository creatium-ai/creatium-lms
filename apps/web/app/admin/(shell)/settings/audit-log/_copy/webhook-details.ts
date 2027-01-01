import { WebhookEvent } from '@open-lms/contracts';
import { EVENT_LABELS } from '../../webhooks/_copy';

const eventName = (event: string): string => {
  const known = WebhookEvent.safeParse(event);
  return known.success ? EVENT_LABELS[known.data] : event;
};

/** What the log keeps of a webhook. Its address can hold a key, so only the host is there. */
export const WEBHOOK_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  webhookHost: ([host]) => `Sent to: ${host}`,
  webhookEvents: (events) => `Sent when: ${events.map(eventName).join(', ')}`,
};
