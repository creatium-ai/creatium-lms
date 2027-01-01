import { type Webhook, WEBHOOK_EVENTS, WebhookDelivery, WebhookFailure } from '@open-lms/contracts';
import { type WebhookDeliveryRow, type WebhookRow } from '@open-lms/db';
import { type Webhooks } from './settings.js';

/** Each event once, in the one order there is, so that two saves of the same are the same. */
export const inOrder = (events: readonly string[]) =>
  WEBHOOK_EVENTS.filter((event) => events.includes(event));

/** Until when the secret before this one signs too, or nothing when it does not. */
function oldSecretUntil(row: WebhookRow, { box, now = Date.now }: Webhooks): string | undefined {
  const { oldSealedWith: sealedWith, oldSecretUntil: until } = row;
  const signs = until !== null && until.getTime() > now();
  return signs && sealedWith !== null && box?.knows({ sealedWith })
    ? until.toISOString()
    : undefined;
}

export function toWebhook(row: WebhookRow, webhooks: Webhooks): Webhook {
  const { box } = webhooks;
  const until = oldSecretUntil(row, webhooks);
  return {
    id: row.id,
    url: row.url,
    events: inOrder(row.events),
    ...(row.toolId !== null && { toolId: row.toolId }),
    ...(row.directoryIds && { directoryIds: true as const }),
    createdAt: row.createdAt.toISOString(),
    revision: row.revision,
    ...(until && { oldSecretUntil: until }),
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
