import 'server-only';
import {
  AdminNotification,
  AdminNotifications,
  LearnerNotifications,
  NotificationParams,
  UnopenedNotifications,
  type CreateNotificationBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, telling } from './admin-call';
import { callApi } from './call';

const admin = '/admin/notifications';
const inbox = '/me/notifications';
const get = 'GET';
// The shared API reader returns null for an empty 204 response.
const empty = z.null();

export const listNotifications = (cursor?: string) =>
  callAdminApi({ path: admin, shape: AdminNotifications, query: { cursor } });

export const createNotification = (body: CreateNotificationBody) =>
  telling(
    { method: 'POST', path: admin, body, shape: AdminNotification },
    'too_many_requests',
    'limit',
  );

export const cancelNotification = (id: string) =>
  callAdminApi({ method: 'DELETE', path: `${admin}/${id}`, shape: empty });

export const myNotifications = (cursor?: string) =>
  callApi({ method: get, path: inbox, shape: LearnerNotifications, query: { cursor } });

export const unopened = () =>
  callApi({
    method: get,
    path: inbox + '/unopened',
    shape: UnopenedNotifications,
    timeoutMs: 2000,
  });

const target = z.union([NotificationParams.strict(), z.strictObject({ all: z.literal(true) })]);

export async function markOpened(input: unknown) {
  const result = target.safeParse(input);
  if (!result.success) {
    return {
      ok: false,
      failure: { code: 'validation_failed', status: 400, requestId: null },
    } as const;
  }
  const path = 'id' in result.data ? `${inbox}/${result.data.id}` : inbox;
  return callApi({ method: 'PUT', path: path + '/opened', shape: empty });
}
