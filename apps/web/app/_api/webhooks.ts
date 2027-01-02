import 'server-only';
import {
  IssuedWebhook,
  Webhook,
  WebhookDeliveries,
  WebhookDelivery,
  WebhookList,
  type NewWebhookBody,
  type WebhookEventsBody,
  type WebhookSeen,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult } from './admin-call';

const WEBHOOKS = '/admin/webhooks';
/** Longer than the ten seconds the API waits for the other system. */
const TEST_TIMEOUT_MS = 20_000;
const one = (id: string): string => `${WEBHOOKS}/${encodeURIComponent(id)}`;

export const fetchWebhooks = (): Promise<ApiResult<WebhookList>> =>
  callAdminApi({ path: WEBHOOKS, shape: WebhookList });

export const fetchWebhookDeliveries = (id: string): Promise<ApiResult<WebhookDeliveries>> =>
  callAdminApi({ path: `${one(id)}/deliveries`, shape: WebhookDeliveries });

export const createWebhook = (body: NewWebhookBody): Promise<ApiResult<IssuedWebhook>> =>
  callAdminApi({ method: 'POST', path: WEBHOOKS, body, shape: IssuedWebhook });

export const changeWebhook = (id: string, body: WebhookEventsBody): Promise<ApiResult<Webhook>> =>
  callAdminApi({ method: 'PUT', path: one(id), body, shape: Webhook });

export const renewWebhookSecret = (
  id: string,
  body: WebhookSeen,
): Promise<ApiResult<IssuedWebhook>> =>
  callAdminApi({ method: 'POST', path: `${one(id)}/secret`, body, shape: IssuedWebhook });

// The API answers a removal with no body, which reads as null.
export const removeWebhook = (id: string): Promise<ApiResult<null>> =>
  callAdminApi({ method: 'DELETE', path: one(id), shape: z.null() });

export const testWebhook = (id: string): Promise<ApiResult<WebhookDelivery>> =>
  callAdminApi({
    method: 'POST',
    path: `${one(id)}/test`,
    shape: WebhookDelivery,
    timeoutMs: TEST_TIMEOUT_MS,
  });
