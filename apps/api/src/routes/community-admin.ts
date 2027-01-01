import {
  ClosedCommunityPostBody,
  CommunityParams,
  CommunityReports,
  CommunitySettings,
  PINS_FULL,
  PinnedCommunityPostBody,
} from '@open-lms/contracts';
import {
  closeCommunityPost,
  closeCommunityReports,
  type Database,
  getCommunitySettings,
  listCommunityReports,
  type ModerationResult,
  pinCommunityPost,
  removeCommunityPost,
  updateCommunitySettings,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { noSuchPost, requireCommunity, RUNS_COMPANY } from './community-access.js';

type UseDb = () => Database;

const access = RUNS_COMPANY;
const policy = peoplePolicy(access);
const SETTINGS = '/admin/community';
const REPORTS = '/community/reports';
const POST = '/community/posts/:id';
const NOT_ALLOWED = 'not_allowed';
const params = CommunityParams;
const none = { response: z.undefined(), status: 204 } as const;
const errors = ['not_found' as const];

const FULL = 'Unpin another post first';
const REFUSED: Readonly<Record<Exclude<ModerationResult, 'done'>, () => ApiError>> = {
  not_found: noSuchPost,
  not_allowed: () => refusalOf(NOT_ALLOWED),
  full: () => new ApiError('conflict', FULL, [{ path: PINS_FULL, message: FULL }]),
};
function done(outcome: ModerationResult): undefined {
  if (outcome !== 'done') {
    throw REFUSED[outcome]();
  }
  return undefined;
}

function registerSwitch(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: SETTINGS,
    access,
    response: CommunitySettings,
    handler: ({ principal }) => getCommunitySettings(db(), principal.organisationId),
  });

  api.route({
    method: 'put',
    path: SETTINGS,
    access,
    body: CommunitySettings,
    response: CommunitySettings,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body }) => {
      const actor = actorOf(principal, requestId);
      const result = await updateCommunitySettings(db(), actor, policy, body);
      if (result.status === 'updated') {
        return result.settings;
      }
      throw result.status === NOT_ALLOWED
        ? refusalOf(NOT_ALLOWED)
        : new ApiError('conflict', 'Somebody else changed this. Reload and try again.');
    },
  });
}

function registerReports(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: REPORTS,
    access,
    response: CommunityReports,
    errors,
    handler: async ({ principal }) => {
      await requireCommunity(db(), principal);
      return { items: await listCommunityReports(db(), principal) };
    },
  });

  /** Leaves what was reported as it is. The id is the one of the post or the reply. */
  api.route({
    method: 'delete',
    path: `${REPORTS}/:id`,
    access,
    params,
    ...none,
    errors,
    handler: async ({ principal, requestId, params: { id } }) =>
      done(await closeCommunityReports(db(), actorOf(principal, requestId), policy, id)),
  });
}

function registerPosts(api: Api, db: UseDb): void {
  api.route({
    method: 'delete',
    path: POST,
    access,
    params,
    ...none,
    errors,
    handler: async ({ principal, requestId, params: { id } }) =>
      done(await removeCommunityPost(db(), actorOf(principal, requestId), policy, id)),
  });

  api.route({
    method: 'put',
    path: `${POST}/closed`,
    access,
    params,
    body: ClosedCommunityPostBody,
    ...none,
    errors,
    handler: async ({ principal, requestId, params: { id }, body: { closed } }) => {
      const actor = actorOf(principal, requestId);
      return done(await closeCommunityPost(db(), actor, policy, { id, closed }));
    },
  });

  api.route({
    method: 'put',
    path: `${POST}/pinned`,
    access,
    params,
    body: PinnedCommunityPostBody,
    ...none,
    errors: [...errors, 'conflict'],
    handler: async ({ principal, requestId, params: { id }, body: { pinned } }) => {
      const actor = actorOf(principal, requestId);
      return done(await pinCommunityPost(db(), actor, policy, { id, pinned }));
    },
  });
}

/** What an admin has of Community: the switch, what was reported, and order in the list. */
export function registerCommunityAdmin(api: Api, db: UseDb): void {
  registerSwitch(api, db);
  registerReports(api, db);
  registerPosts(api, db);
}
