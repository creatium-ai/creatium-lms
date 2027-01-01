import { z } from 'zod';
import { ContentUrl } from './courses/content.js';

/** What a company can be told about. A name is never used again for anything else. */
export const WEBHOOK_EVENTS = ['course.completed', 'course.assigned'] as const;
export const WebhookEvent = z.enum(WEBHOOK_EVENTS);
export type WebhookEvent = z.infer<typeof WebhookEvent>;
/** Sent by hand only, so nobody chooses it. */
export const WEBHOOK_TEST = 'webhook.test';

/** Addresses one company can have. */
export const MAX_WEBHOOKS = 10;

/** Why there was no answer. It does not say what stood at the address. */
export const WEBHOOK_PROBLEMS = ['not_allowed', 'unreachable', 'timed_out'] as const;
export const WebhookProblem = z.enum(WEBHOOK_PROBLEMS);
export type WebhookProblem = z.infer<typeof WebhookProblem>;

const Time = z.iso.datetime({ offset: true });
const Revision = z.int().nonnegative();
const Events = z
  .array(WebhookEvent)
  .min(1, 'Choose at least one event')
  .refine((events) => new Set(events).size === events.length, 'Name each event once');

export const AddWebhookBody = z.strictObject({
  url: ContentUrl,
  events: Events,
  /** Also sends the person's name and work email. Without it only ids are sent. */
  withNameAndEmail: z.boolean().default(false),
});
export type AddWebhookBody = z.infer<typeof AddWebhookBody>;

/** What the sender saw. Refused (409) when it is another by now. */
export const WebhookSeen = z.strictObject({ revision: Revision });
export type WebhookSeen = z.infer<typeof WebhookSeen>;

/** What is left out stays as it is. */
export const ChangeWebhookBody = WebhookSeen.extend({
  url: ContentUrl.optional(),
  events: Events.optional(),
  withNameAndEmail: z.boolean().optional(),
  isOn: z.boolean().optional(),
});
export type ChangeWebhookBody = z.infer<typeof ChangeWebhookBody>;

export const WebhookParams = z.object({ webhookId: z.guid().toLowerCase() });

export const Webhook = z.object({
  id: z.guid(),
  url: z.string(),
  events: z.array(WebhookEvent),
  withNameAndEmail: z.boolean(),
  isOn: z.boolean(),
  /** Until then each webhook is signed with the old secret too. Null: there is no old one. */
  oldSecretUntil: Time.nullable(),
  /** The server can no longer read the secret, so nothing is sent until there is a new one. */
  needsNewSecret: z.boolean(),
  revision: Revision,
  createdAt: Time,
  updatedAt: Time,
});
export type Webhook = z.infer<typeof Webhook>;

export const WebhookList = z.object({ items: z.array(Webhook) });
export type WebhookList = z.infer<typeof WebhookList>;

/** The only answer that holds the secret: the one that made it. */
export const WebhookWithSecret = Webhook.extend({ secret: z.string() });
export type WebhookWithSecret = z.infer<typeof WebhookWithSecret>;

export const WebhookTestResult = z.object({
  /** The receiver answered with a status code from 200 to 299. A redirect is none of them. */
  delivered: z.boolean(),
  status: z.int().nullable(),
  problem: WebhookProblem.nullable(),
});
export type WebhookTestResult = z.infer<typeof WebhookTestResult>;
