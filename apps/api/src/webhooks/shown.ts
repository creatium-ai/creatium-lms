import { type Webhook, WEBHOOK_EVENTS, WebhookDelivery, WebhookFailure } from '@open-lms/contracts';
import { type WebhookDeliveryRow, type WebhookRow } from '@open-lms/db';
import { type SecretBox } from '../modules/secrets/secret-box.js';

/** Each event once, in the one order there is, so that two saves of the same are the same. */
export const inOrder = (events: readonly string[]) =>
  WEBHOOK_EVENTS.filter((event) => events.includes(event));

export function toWebhook(row: WebhookRow, box?: SecretBox): Webhook {
  return {
    id: row.id,
    url: row.url,
    events: inOrder(row.events),
    ...(row.toolId !== null && { toolId: row.toolId }),
    ...(row.directoryIds && { directoryIds: true as const }),
    createdAt: row.createdAt.toISOString(),
    ...(box && !box.knows(row) && { secretLost: true as const }),
  };
}

export function toDelivery(row: WebhookDeliveryRow): WebhookDelivery {
  return {
    id: row.id,
    event: WebhookDelivery.shape.event.parse(row.event),
    courseTitle: row.courseTitle,
    state: row.state,
    tries: row.tries,
    httpStatus: row.httpStatus,
    failure: WebhookFailure.safeParse(row.failure).data ?? null,
    happenedAt: row.happenedAt.toISOString(),
    nextTryAt: row.state === 'waiting' ? row.sendAt.toISOString() : null,
  };
}
