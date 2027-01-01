import { oneOf } from './audit-roles.js';

const EVENTS = ['person.enrolled', 'course.completed', 'certificate.given'] as const;
/** The same as `WebhookEvent` in the API's shapes. */
export type WebhookEventName = (typeof EVENTS)[number];

/** Only the host of the address: what stands after it can hold a key of the other system. */
export interface WebhookPlace {
  webhookHost: string;
}
/** The rest of the address can be long, or a key. */
export const hostOf = (url: string): string => new URL(url).host;
const SHARED_IDS = ['tool', 'directory'] as const;
/** Whose ids for people it has. Left out when they are its own. */
export type WebhookAdded = WebhookWithEvents & { webhookIds?: (typeof SHARED_IDS)[number] };
export type WebhookWithEvents = WebhookPlace & { webhookEvents: WebhookEventName[] };

export interface WebhooksAudit {
  'webhook.added': WebhookAdded;
  'webhook.changed': WebhookWithEvents;
  'webhook.secret_renewed': WebhookPlace;
  'webhook.removed': WebhookPlace;
  'webhook.tested': WebhookPlace;
}

function place({ webhookHost }: WebhookPlace): WebhookPlace {
  if (typeof webhookHost !== 'string') {
    throw new Error('audit: expected the host of a webhook');
  }
  return { webhookHost };
}

const withEvents = ({ webhookHost, webhookEvents }: WebhookWithEvents): WebhookWithEvents => ({
  ...place({ webhookHost }),
  webhookEvents: webhookEvents.map((event) => oneOf(EVENTS, event, 'an event')),
});

const added = ({ webhookIds, ...rest }: WebhookAdded): WebhookAdded => ({
  ...withEvents(rest),
  ...(webhookIds && { webhookIds: oneOf(SHARED_IDS, webhookIds, 'whose ids') }),
});

export const WEBHOOKS_DETAILS: {
  [A in keyof WebhooksAudit]: (given: WebhooksAudit[A]) => WebhooksAudit[A];
} = {
  'webhook.added': added,
  'webhook.changed': withEvents,
  'webhook.secret_renewed': place,
  'webhook.removed': place,
  'webhook.tested': place,
};

export const WEBHOOKS_TARGETS = {
  'webhook.added': 'organisation',
  'webhook.changed': 'organisation',
  'webhook.secret_renewed': 'organisation',
  'webhook.removed': 'organisation',
  'webhook.tested': 'organisation',
} as const satisfies Record<keyof WebhooksAudit, string>;
