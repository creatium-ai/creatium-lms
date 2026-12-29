import {
  GroupMemberIdsBody,
  GroupMembersAdded,
  GroupMembersPage,
  GroupMembersQuery,
  GroupMembersRemoved,
  GroupParams,
  GroupsOfPersonPage,
  GroupsOfPersonParams,
  GroupsOfPersonQuery,
} from '@open-lms/contracts';
import {
  addMembersByHand,
  countGroupMembers,
  listGroupMembers,
  listGroupsOfPerson,
  removeMembersByHand,
  type Database,
} from '@open-lms/db';
import {
  foundOr,
  NO_SUCH_GROUP,
  NO_SUCH_PERSON,
  toGroupOfPerson,
  toMember,
} from '../groups/answer.js';
import {
  decodeCursor,
  encodeCursor,
  encodeMemberCursor,
  memberPositionOf,
} from '../groups/cursor.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { groupMembersTool } from './people-tools.js';

const READ_PEOPLE = 'people.read';
const MANAGE_PEOPLE = 'people.manage';

function registerReading(api: Api, db: () => Database): void {
  /** The people in a group by name, deactivated people included and marked. */
  api.route({
    method: 'get',
    path: '/groups/:id/members',
    access: READ_PEOPLE,
    params: GroupParams,
    query: GroupMembersQuery,
    response: GroupMembersPage,
    mcp: groupMembersTool,
    handler: async ({ principal, params, query }) => {
      const { organisationId } = principal;
      const { q: search, limit } = query;
      const after = await memberPositionOf(db(), organisationId, query.cursor);
      const [found, total] = await Promise.all([
        listGroupMembers(db(), organisationId, params.id, { search, limit, after }),
        query.total ? countGroupMembers(db(), organisationId, params.id, search) : undefined,
      ]);
      const { members, next } = foundOr(found, NO_SUCH_GROUP);
      return { items: members.map(toMember), nextCursor: encodeMemberCursor(next), total };
    },
  });

  /** The groups one person is in, for the person's page. */
  api.route({
    method: 'get',
    path: '/people/:id/groups',
    access: READ_PEOPLE,
    params: GroupsOfPersonParams,
    query: GroupsOfPersonQuery,
    response: GroupsOfPersonPage,
    handler: async ({ principal, params, query }) => {
      const page = foundOr(
        await listGroupsOfPerson(db(), principal.organisationId, params.id, {
          limit: query.limit,
          after: decodeCursor(query.cursor),
        }),
        NO_SUCH_PERSON,
      );
      return { items: page.groups.map(toGroupOfPerson), nextCursor: encodeCursor(page.next) };
    },
  });
}

function registerChanging(api: Api, db: () => Database): void {
  /** Adds people by hand. Safe to send twice; the answer says what became of each id. */
  api.route({
    method: 'post',
    path: '/groups/:id/members/add',
    access: MANAGE_PEOPLE,
    params: GroupParams,
    body: GroupMemberIdsBody,
    response: GroupMembersAdded,
    handler: async ({ principal, params, body, requestId }) =>
      foundOr(
        await addMembersByHand(db(), actorOf(principal, requestId), params.id, body.personIds),
        NO_SUCH_GROUP,
      ),
  });

  /** Removes what was added by hand. Safe to send twice; a rule's or a sync's hold stays. */
  api.route({
    method: 'post',
    path: '/groups/:id/members/remove',
    access: MANAGE_PEOPLE,
    params: GroupParams,
    body: GroupMemberIdsBody,
    response: GroupMembersRemoved,
    handler: async ({ principal, params, body, requestId }) =>
      foundOr(
        await removeMembersByHand(db(), actorOf(principal, requestId), params.id, body.personIds),
        NO_SUCH_GROUP,
      ),
  });
}

export function registerGroupMemberRoutes(api: Api, db: () => Database): void {
  registerReading(api, db);
  registerChanging(api, db);
}
