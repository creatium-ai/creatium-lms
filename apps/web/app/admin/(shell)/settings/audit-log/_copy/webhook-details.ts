import { WebhookEvent } from '@open-lms/contracts';
import { EVENT_LABELS } from '../../webhooks/_copy';

const eventName = (event: string): string => {
  const known = WebhookEvent.safeParse(event);
  return known.success ? EVENT_LABELS[known.data] : event;
};
const WHOSE_IDS: Readonly<Record<string, string>> = {
  tool: 'of an outside tool',
  directory: 'of the directory sync',
};

/** What the log keeps of a webhook. Its address can hold a key, so only the host is there. */
export const WEBHOOK_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  webhookHost: ([host]) => `Sent to: ${host}`,
  webhookEvents: (events) => `Sent when: ${events.map(eventName).join(', ')}`,
  webhookIds: ([whose = '']) => `Ids for people: ${WHOSE_IDS[whose] ?? whose}`,
};
