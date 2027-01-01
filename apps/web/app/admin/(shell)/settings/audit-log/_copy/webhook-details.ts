import { WebhookEvent } from '@open-lms/contracts';
import { ADDON_DETAILS } from './addon-details';
import { EVENT_LABELS } from '../../webhooks/_copy';

const eventName = (event: string): string => {
  const known = WebhookEvent.safeParse(event);
  return known.success ? EVENT_LABELS[known.data] : event;
};
const WHOSE_IDS: Readonly<Record<string, string>> = {
  tool: 'of an outside tool',
  directory: 'of the directory sync',
};

/** What the log keeps of an add-on and of a webhook. Its address can hold a key, so only the host. */
export const WEBHOOK_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  ...ADDON_DETAILS,
  webhookHost: ([host]) => `Sent to: ${host}`,
  webhookEvents: (events) => `Sent when: ${events.map(eventName).join(', ')}`,
  webhookIds: ([whose = '']) => `Ids for people: ${WHOSE_IDS[whose] ?? whose}`,
};
