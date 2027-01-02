import {
  AdminNotification,
  AdminNotifications,
  AdminNotificationsQuery,
  CreateNotificationBody,
  isCursorTime,
  LearnerNotifications,
  NotificationParams,
  NotificationsQuery,
  UnopenedNotifications,
} from '@open-lms/contracts';
import {
  countUnopened,
  createNotification,
  DAILY_NOTIFICATIONS,
  deleteNotification,
  getMessageSettings,
  listNotifications,
  myNotifications,
  openAllNotifications,
  openNotification,
  type Database,
} from '@open-lms/db';
import { registerNotificationAudience, unavailablePeople } from './notification-audience.js';
import { registerNotificationReach } from './notification-reach.js';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import type { Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { communityMe } from './community-access.js';
import { registerDeviceRoutes } from './devices.js';

const admin = '/admin/notifications';
const inbox = '/me/notifications';
const access = 'platform.manage';
const signedIn = 'signed-in';
const policy = peoplePolicy(access);
const cursor = z.strictObject({ at: z.string().refine(isCursorTime), id: z.guid() });
const missing = 'not_found';
const get = 'get';
const none = { response: z.undefined(), status: 204 };
type UseDb = () => Database;

const page = ({ limit, cursor: text, search }: NotificationsQuery) => ({
  search,
  limit: limit + 1,
  after: decodeCursor(cursor, text),
});
function answer<T extends { id: string }>(rows: T[], limit: number, time: (item: T) => string) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    last && rows.length > limit ? encodeCursor({ at: time(last), id: last.id }) : null;
  return { items, nextCursor };
}

function registerLists(api: Api, db: UseDb) {
  api.route({
    method: get,
    path: admin,
    access,
    query: AdminNotificationsQuery,
    response: AdminNotifications,
    handler: async ({ principal, query }) => {
      const rows = await listNotifications(db(), principal.organisationId, {
        ...page(query),
        id: query.id,
      });
      return answer(rows, query.limit, (item) => item.sendAt);
    },
  });
  api.route({
    method: get,
    path: inbox,
    access: signedIn,
    query: NotificationsQuery,
    response: LearnerNotifications,
    handler: async ({ principal, query }) => {
      const rows = await myNotifications(db(), communityMe(principal), page(query));
      return answer(rows, query.limit, (item) => item.when);
    },
  });
  api.route({
    method: get,
    path: inbox + '/unopened',
    access: signedIn,
    response: UnopenedNotifications,
    handler: async ({ principal }) => {
      const [count, messages] = await Promise.all([
        countUnopened(db(), principal),
        getMessageSettings(db(), principal.organisationId),
      ]);
      return { count, ...(messages.enabled && { messages: true as const }) };
    },
  });
}

function registerOpened(api: Api, db: UseDb) {
  api.route({
    method: 'put',
    path: inbox + '/:id/opened',
    access: signedIn,
    params: NotificationParams,
    ...none,
    errors: [missing],
    handler: async ({ principal, params }) => {
      if (!(await openNotification(db(), principal, params.id))) {
        throw new ApiError(missing, 'There is no such notification');
      }
      return undefined;
    },
  });
  api.route({
    method: 'put',
    path: inbox + '/opened',
    access: signedIn,
    ...none,
    handler: async ({ principal }) => {
      await openAllNotifications(db(), principal);
      return undefined;
    },
  });
}

type Reason = 'not_allowed' | 'not_found' | 'limit' | 'empty_group' | 'renamed_group';
function refused(reason: Reason) {
  if (reason === 'empty_group') {
    const message = 'Nobody in this group is active anymore.';
    return new ApiError(missing, message, [{ path: 'body.audience.members', message }]);
  }
  if (reason === 'renamed_group') {
    const message = 'This group has a new name.';
    return new ApiError(missing, message, [{ path: 'body.audience.name', message }]);
  }
  if (reason === 'not_allowed') {
    return refusalOf(reason);
  }
  if (reason === 'limit') {
    return new ApiError(
      'too_many_requests',
      `Your company can create up to ${DAILY_NOTIFICATIONS} notifications per UTC day`,
    );
  }
  return new ApiError(missing, 'The audience, course, or notification was not found');
}

export function registerNotificationRoutes(api: Api, db: UseDb, pushEnabled?: boolean) {
  registerDeviceRoutes(api, db, pushEnabled);
  registerNotificationAudience(api, db, refused);
  registerNotificationReach(api, db);
  registerLists(api, db);
  registerOpened(api, db);
  registerSend(api, db);
  registerDelete(api, db);
}

function registerSend(api: Api, db: UseDb) {
  api.route({
    method: 'post',
    path: admin,
    access,
    body: CreateNotificationBody,
    response: AdminNotification,
    status: 201,
    errors: [missing, 'too_many_requests'],
    handler: async ({ principal, requestId, body }) => {
      const result = await createNotification(db(), actorOf(principal, requestId), policy, body);
      if (typeof result === 'string') {
        throw refused(result);
      }
      if ('unavailable' in result) {
        throw unavailablePeople(result.unavailable, 'body.audience.ids.');
      }
      return result;
    },
  });
}

function registerDelete(api: Api, db: UseDb) {
  api.route({
    method: 'delete',
    path: admin + '/:id',
    access,
    params: NotificationParams,
    ...none,
    errors: [missing],
    handler: async ({ principal, requestId, params }) => {
      const actor = actorOf(principal, requestId);
      const result = await deleteNotification(db(), actor, policy, params.id);
      if (result !== 'deleted') {
        throw refused(result);
      }
      return undefined;
    },
  });
}
