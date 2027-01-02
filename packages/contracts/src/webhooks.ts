import { z } from 'zod';

/** What another system can be told about, in the order the admin sees them. */
export const WEBHOOK_EVENTS = ['person.enrolled', 'course.completed', 'certificate.given'] as const;
export const WebhookEvent = z.enum(WEBHOOK_EVENTS);
export type WebhookEvent = z.infer<typeof WebhookEvent>;

export const WEBHOOK_LIMITS = {
  /** Addresses in one company. */
  webhooks: 5,
  url: 2000,
  /** The newest messages shown for each address. */
  deliveries: 10,
} as const;

/** An https address without a login in it. Where it leads is checked by the server. */
function isWebhookUrl(text: string): boolean {
  if (!URL.canParse(text)) {
    return false;
  }
  const { protocol, username, password, hash } = new URL(text);
  return protocol === 'https:' && username === '' && password === '' && hash === '';
}

export const WebhookUrl = z
  .string()
  .trim()
  .max(WEBHOOK_LIMITS.url)
  .refine(isWebhookUrl, 'Enter an address that starts with https://');

const Events = z
  .array(WebhookEvent)
  .min(1)
  .max(WEBHOOK_EVENTS.length)
  .refine((events) => new Set(events).size === events.length, 'Name each event once');

/**
 * `toolId`: the outside tool it belongs to, so that people have the same id in both.
 * `directoryIds`: it is the system that manages the people, and has the ids of the directory sync.
 */
export const NewWebhookBody = z
  .strictObject({
    url: WebhookUrl,
    events: Events,
    toolId: z.guid().optional(),
    directoryIds: z.literal(true).optional(),
  })
  .refine(({ toolId, directoryIds }) => !toolId || !directoryIds, 'Choose one kind of ids');
export type NewWebhookBody = z.infer<typeof NewWebhookBody>;

/** What the sender saw. Refused (409) when somebody else changed the webhook since. */
export const WebhookSeen = z.strictObject({ revision: z.int().nonnegative() });
export type WebhookSeen = z.infer<typeof WebhookSeen>;

export const WebhookEventsBody = WebhookSeen.extend({ events: Events });
export type WebhookEventsBody = z.infer<typeof WebhookEventsBody>;

export const WebhookParams = z.strictObject({ id: z.guid() });

export const Webhook = z.object({
  id: z.guid(),
  url: z.string(),
  events: z.array(WebhookEvent),
  toolId: z.guid().optional(),
  directoryIds: z.literal(true).optional(),
  createdAt: z.iso.datetime(),
  /** One more after each change. */
  revision: z.int().nonnegative(),
  /** Until then messages are signed with the secret before this one too. */
  oldSecretUntil: z.iso.datetime().optional(),
  /** The server's key was changed and its secret no longer opens: nothing is sent. */
  secretLost: z.literal(true).optional(),
  /** It is of an add-on that is stopped, or that this server tells nothing. Only in the list. */
  stopped: z.literal(true).optional(),
});
export type Webhook = z.infer<typeof Webhook>;

export const WebhookList = z.object({
  items: z.array(Webhook),
  /** The server has no key to keep a secret with, so none can be added. */
  needsKey: z.literal(true).optional(),
  /** The outside tools one can belong to. */
  tools: z.array(z.object({ id: z.guid(), name: z.string() })).optional(),
  /** A directory sync is in use, so one can have its ids. */
  directory: z.literal(true).optional(),
});
export type WebhookList = z.infer<typeof WebhookList>;

/** A webhook with a secret just made. This is the only answer that holds the secret. */
export const IssuedWebhook = Webhook.extend({ secret: z.string().min(1) });
export type IssuedWebhook = z.infer<typeof IssuedWebhook>;

/** Why a message did not arrive. */
export const WEBHOOK_FAILURES = [
  'NOT_ALLOWED',
  'NO_ANSWER',
  'REDIRECTED',
  'REFUSED',
  'SECRET_LOST',
  'TOO_LATE',
] as const;
export const WebhookFailure = z.enum(WEBHOOK_FAILURES);
export type WebhookFailure = z.infer<typeof WebhookFailure>;

export const WebhookDelivery = z.object({
  /** The id the other system sees. It stays the same each time the message is tried. */
  id: z.guid(),
  event: z.enum([...WEBHOOK_EVENTS, 'test']),
  courseTitle: z.string().nullable(),
  state: z.enum(['waiting', 'sent', 'failed']),
  tries: z.int().nonnegative(),
  /** What the address answered last. */
  httpStatus: z.int().nullable(),
  failure: WebhookFailure.nullable(),
  happenedAt: z.iso.datetime(),
  /** While it waits: when it is tried next. */
  nextTryAt: z.iso.datetime().nullable(),
});
export type WebhookDelivery = z.infer<typeof WebhookDelivery>;

export const WebhookDeliveries = z.object({ items: z.array(WebhookDelivery) });
export type WebhookDeliveries = z.infer<typeof WebhookDeliveries>;

/**
 * The body of a message. Ids, the name of the course and a time, and nothing else: never a name,
 * an email, a score or an answer. Whoever adds a field sends it to every address there is.
 */
export const WebhookMessage = z.strictObject({
  id: z.guid(),
  type: z.enum([...WEBHOOK_EVENTS, 'test']),
  timestamp: z.iso.datetime(),
  data: z.strictObject({
    /**
     * Random, and of this one receiver: the `sub` of its tool, or an id of this webhook alone. Only
     * the system that manages the people has the `id` of the directory sync.
     */
    personId: z.guid().optional(),
    courseId: z.guid().optional(),
    courseTitle: z.string().optional(),
    certificateId: z.guid().optional(),
  }),
});
export type WebhookMessage = z.infer<typeof WebhookMessage>;
