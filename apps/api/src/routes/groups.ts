import { z } from 'zod';
import {
  Group,
  GroupChangesBody,
  GroupParams,
  GroupSeen,
  GroupsPage,
  GroupsQuery,
  NewGroupBody,
} from '@open-lms/contracts';
import {
  countGroups,
  createGroupByHand,
  deleteGroupByHand,
  findGroupToChange,
  listGroups,
  updateGroupByHand,
  type Database,
} from '@open-lms/db';
import { foundOr, groupOr, NO_SUCH_GROUP, refusalOf, toGroup } from '../groups/answer.js';
import { decodeCursor, encodeCursor } from '../groups/cursor.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { actorOf } from '../people/answer.js';
import { registerGroupMemberRoutes } from './group-members.js';
import { listGroupsTool } from './people-tools.js';

const GROUP_PATH = '/groups/:id';
const READ_PEOPLE = 'people.read';
const MANAGE_PEOPLE = 'people.manage';

function registerReading(api: Api, db: () => Database): void {
  /** The organisation's groups by name, each with how many people are in it. */
  api.route({
    method: 'get',
    path: '/groups',
    access: READ_PEOPLE,
    query: GroupsQuery,
    response: GroupsPage,
    mcp: listGroupsTool,
    handler: async ({ principal, query }) => {
      const { organisationId } = principal;
      const { q: search, source, limit } = query;
      const after = decodeCursor(query.cursor);
      const [page, total] = await Promise.all([
        listGroups(db(), organisationId, { search, source, limit, after }),
        query.total ? countGroups(db(), organisationId, { search, source }) : undefined,
      ]);
      return { items: page.groups.map(toGroup), nextCursor: encodeCursor(page.next), total };
    },
  });

  api.route({
    method: 'get',
    path: GROUP_PATH,
    access: READ_PEOPLE,
    params: GroupParams,
    response: Group,
    handler: async ({ principal, params }) =>
      toGroup(
        foundOr(await findGroupToChange(db(), principal.organisationId, params.id), NO_SUCH_GROUP),
      ),
  });
}

function registerChanging(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/groups',
    access: MANAGE_PEOPLE,
    body: NewGroupBody,
    response: Group,
    status: 201,
    handler: async ({ principal, body, requestId }) =>
      groupOr(await createGroupByHand(db(), actorOf(principal, requestId), body)),
  });

  /** Renames a group or changes its description. Only a group made by hand. */
  api.route({
    method: 'patch',
    path: GROUP_PATH,
    access: MANAGE_PEOPLE,
    params: GroupParams,
    body: GroupChangesBody,
    response: Group,
    handler: async ({ principal, params, body, requestId }) =>
      groupOr(await updateGroupByHand(db(), actorOf(principal, requestId), params.id, body)),
  });
}

/**
 * Removes the group and every membership in it; the people stay. Only a group made by hand, and only
 * while the people in it are those the sender saw.
 */
function registerDeletion(api: Api, db: () => Database): void {
  api.route({
    method: 'delete',
    path: GROUP_PATH,
    access: MANAGE_PEOPLE,
    params: GroupParams,
    query: GroupSeen,
    response: z.null(),
    status: 204,
    handler: async ({ principal, params, query, requestId }) => {
      const seen = {
        members: query.seenMembers,
        lastAddedAt: seenOf({ savedAt: query.seenLastAddedAt }),
      };
      const outcome = await deleteGroupByHand(db(), actorOf(principal, requestId), params.id, seen);
      if (outcome !== 'deleted') {
        throw refusalOf(outcome);
      }
      return null;
    },
  });
}

export function registerGroupRoutes(api: Api, db: () => Database): void {
  registerReading(api, db);
  registerChanging(api, db);
  registerDeletion(api, db);
  registerGroupMemberRoutes(api, db);
}
