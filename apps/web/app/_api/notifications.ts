import 'server-only';
import {
  NotificationPeople,
  NotificationGroups,
  NotificationGroup,
  NotificationReach,
  NotificationResult,
  type NotificationPeopleQuery,
  type NotificationReachBody,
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
const post = 'POST';
// The shared API reader returns null for an empty 204 response.
const empty = z.null();

export const listNotifications = (cursor?: string) =>
  callAdminApi({ path: admin, shape: AdminNotifications, query: { cursor } });

/** The newest with these words in the title or the message. */
export const searchNotifications = (search: string, limit: number) =>
  callAdminApi({
    path: admin,
    shape: AdminNotifications,
    query: { search, limit: String(limit) },
  });

/** One of them, as the list shows it. */
export const findNotification = (id: string) =>
  callAdminApi({ path: admin, shape: AdminNotifications, query: { id } });

export const createNotification = (body: CreateNotificationBody) =>
  telling(
    { method: post, path: admin, body, shape: AdminNotification },
    'too_many_requests',
    'limit',
  );

export const cancelNotification = (id: string) =>
  callAdminApi({ method: 'DELETE', path: `${admin}/${id}`, shape: empty });

export const myNotifications = (cursor?: string) =>
  callApi({ method: get, path: inbox, shape: LearnerNotifications, query: { cursor } });

export const searchMyNotifications = (search: string, limit: number) =>
  callApi({
    method: get,
    path: inbox,
    shape: LearnerNotifications,
    query: { search, limit: String(limit) },
  });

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

const groups = admin + '/groups';
export const notificationPeople = ({ limit, ...query }: NotificationPeopleQuery) =>
  callAdminApi({
    path: admin + '/people',
    query: { ...query, limit: String(limit) },
    shape: NotificationPeople,
  });
export const notificationReach = (body: NotificationReachBody) =>
  callAdminApi({ method: post, path: admin + '/reach', body, shape: NotificationReach });
export const notificationGroups = () => callAdminApi({ path: groups, shape: NotificationGroups });
export const saveGroup = (body: { name: string; ids: string[] }) =>
  callAdminApi({ method: post, path: groups, body, shape: NotificationGroup });
export const renameGroup = (id: string, name: string) =>
  callAdminApi({
    method: 'PUT',
    path: groups + '/' + id,
    body: { name },
    shape: NotificationGroup,
  });
export const deleteGroup = (id: string) =>
  callAdminApi({ method: 'DELETE', path: groups + '/' + id, shape: empty });
export const notificationResult = (id: string) =>
  callAdminApi({ path: `${admin}/${id}/result`, shape: NotificationResult });
export const remind = (id: string) =>
  telling(
    { method: post, path: `${admin}/${id}/remind`, shape: AdminNotification },
    'too_many_requests',
    'limit',
  );
