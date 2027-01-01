import { fieldsOf, oneOf } from './audit-roles.js';

const PARTS = ['address', 'events', 'nameAndEmail', 'sending'] as const;
export type WebhookPart = (typeof PARTS)[number];
const SWITCH = ['on', 'off'] as const;
type OnOrOff = (typeof SWITCH)[number];

/** Only the host: the rest of an address can hold a key. */
export interface AboutWebhook {
  webhookHost: string;
}
export interface WebhookAdded extends AboutWebhook {
  /** Whether the name and work email of people are sent too. */
  nameAndEmail: OnOrOff;
}
export interface WebhookChange extends AboutWebhook {
  changed: WebhookPart[];
  previousWebhookHost?: string;
  nameAndEmail?: OnOrOff;
  sending?: OnOrOff;
}

export interface WebhookAudit {
  'webhook.added': WebhookAdded;
  'webhook.changed': WebhookChange;
  'webhook.secret_renewed': AboutWebhook;
  'webhook.removed': AboutWebhook;
}

function host(value: unknown): string {
  const address = `https://${String(value)}/`;
  if (!URL.canParse(address) || new URL(address).host !== value) {
    throw new Error('audit: expected the host of an address');
  }
  return value;
}
const onOrOff = (value: unknown): OnOrOff => oneOf(SWITCH, value, 'on or off');
const about = ({ webhookHost }: AboutWebhook): AboutWebhook => ({ webhookHost: host(webhookHost) });
const changedParts = fieldsOf(PARTS);

export const WEBHOOK_DETAILS: {
  [A in keyof WebhookAudit]: (given: WebhookAudit[A]) => WebhookAudit[A];
} = {
  'webhook.added': (given) => ({ ...about(given), nameAndEmail: onOrOff(given.nameAndEmail) }),
  'webhook.changed': (given) => {
    const { previousWebhookHost, nameAndEmail, sending } = given;
    return {
      ...changedParts(given),
      ...about(given),
      ...(previousWebhookHost !== undefined && { previousWebhookHost: host(previousWebhookHost) }),
      ...(nameAndEmail !== undefined && { nameAndEmail: onOrOff(nameAndEmail) }),
      ...(sending !== undefined && { sending: onOrOff(sending) }),
    };
  },
  'webhook.secret_renewed': about,
  'webhook.removed': about,
};

export const WEBHOOK_TARGETS: Record<keyof WebhookAudit, string> = {
  'webhook.added': 'webhook',
  'webhook.changed': 'webhook',
  'webhook.secret_renewed': 'webhook',
  'webhook.removed': 'webhook',
};
