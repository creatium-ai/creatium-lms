import {
  AdminNotification,
  NotificationGroup,
  NotificationGroups,
  NotificationParams,
  NotificationPeople,
  NotificationPeopleQuery,
  NotificationResult,
  RenameNotificationGroup,
  SaveNotificationGroup,
} from '@open-lms/contracts';
import {
  changeNotificationGroup,
  listNotificationGroups,
  listNotificationPeople,
  notificationResult,
  remindNotification,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import type { Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const admin = '/admin/notifications';
const groups = admin + '/groups';
const group = groups + '/:id';
const access = 'platform.manage';
const get = 'get';
const policy = peoplePolicy(access);
const missing = 'not_found';
const conflict = 'conflict';
const errors = [missing, conflict] as const;
const params = NotificationParams;
const cursor = z.strictObject({
  sort: z
    .string()
    .max(480)
    .refine((s) => !s.includes('\0')),
  id: z.guid(),
});
type Db = () => Database;
type Refused = (reason: 'not_allowed' | typeof missing | 'limit') => ApiError;

async function people(db: Database, org: string, query: NotificationPeopleQuery) {
  const limit = query.matches === 'all' ? 500 : query.limit;
  const after = decodeCursor(cursor, query.cursor);
  const rows = await listNotificationPeople(db, org, { ...query, limit }, after);
  if (!rows) {
    throw new ApiError(missing, 'Team or course not found');
  }
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    last && rows.length > items.length ? encodeCursor({ sort: last.sort, id: last.id }) : null;
  if (!query.matches) {
    return { items, nextCursor };
  }
  // An empty later page says nothing about how many there are before it.
  const first =
    items[0] ?? (after && (await listNotificationPeople(db, org, { ...query, limit: 1 }))?.[0]);
  return { items, nextCursor, total: first ? first.total : 0 };
}

export function unavailablePeople(indexes: number[], path: string) {
  const message = 'Person not found';
  return new ApiError(
    missing,
    message,
    indexes.map((i) => ({ path: path + i, message })),
  );
}

function groupAnswer(result: Awaited<ReturnType<typeof changeNotificationGroup>>) {
  if (typeof result !== 'string') {
    if ('unavailable' in result) {
      throw unavailablePeople(result.unavailable, 'body.ids.');
    }
    return result;
  }
  if (result === 'not_allowed') {
    throw refusalOf(result);
  }
  if (result === missing) {
    throw new ApiError(missing, 'Group or person not found');
  }
  throw new ApiError(
    conflict,
    result === 'full' ? 'You can save up to 50 groups' : 'Choose another group name',
  );
}

function registerGroups(api: Api, db: Db) {
  api.route({
    method: get,
    path: groups,
    access,
    response: NotificationGroups,
    handler: async ({ principal }) => ({
      items: await listNotificationGroups(db(), principal.organisationId),
    }),
  });
  api.route({
    method: 'post',
    path: groups,
    access,
    body: SaveNotificationGroup,
    response: NotificationGroup,
    status: 201,
    errors,
    handler: async ({ principal, requestId, body }) => {
      const actor = actorOf(principal, requestId);
      return groupAnswer(await changeNotificationGroup(db(), actor, policy, body));
    },
  });
  registerEdits(api, db);
}
function registerEdits(api: Api, db: Db) {
  api.route({
    method: 'put',
    path: group,
    access,
    params,
    body: RenameNotificationGroup,
    response: NotificationGroup,
    errors,
    handler: async ({ principal, requestId, body, params }) => {
      const actor = actorOf(principal, requestId);
      return groupAnswer(
        await changeNotificationGroup(db(), actor, policy, { ...params, ...body }),
      );
    },
  });
  api.route({
    method: 'delete',
    path: group,
    access,
    params,
    response: z.undefined(),
    status: 204,
    errors: [missing],
    handler: async ({ principal, requestId, params }) => {
      const actor = actorOf(principal, requestId);
      groupAnswer(await changeNotificationGroup(db(), actor, policy, params));
      return undefined;
    },
  });
}

export function registerNotificationAudience(api: Api, db: Db, refused: Refused) {
  registerGroups(api, db);
  api.route({
    method: get,
    path: admin + '/people',
    access,
    query: NotificationPeopleQuery,
    response: NotificationPeople,
    errors: [missing],
    handler: ({ principal, query }) => people(db(), principal.organisationId, query),
  });
  api.route({
    method: get,
    path: admin + '/:id/result',
    access,
    params,
    response: NotificationResult,
    errors: [missing],
    handler: async ({ principal, params }) => {
      const result = await notificationResult(db(), principal.organisationId, params.id);
      if (!result) {
        throw refused(missing);
      }
      return result;
    },
  });
  registerReminder(api, db, refused);
}
function registerReminder(api: Api, db: Db, refused: Refused) {
  api.route({
    method: 'post',
    path: admin + '/:id/remind',
    access,
    params,
    response: AdminNotification,
    status: 201,
    errors: [...errors, 'too_many_requests'],
    handler: async ({ principal, params, requestId }) => {
      const result = await remindNotification(
        db(),
        actorOf(principal, requestId),
        policy,
        params.id,
      );
      if (result === 'unavailable') {
        throw new ApiError(conflict, 'You cannot send a reminder now');
      }
      if (typeof result === 'string') {
        throw refused(result);
      }
      return result;
    },
  });
}
