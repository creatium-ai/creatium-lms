import {
  Badge,
  BADGE_LIMITS,
  BadgeChangesBody,
  BadgeParams,
  BadgePeople,
  BadgePeopleQuery,
  BadgePersonParams,
  Badges,
  BadgeSeen,
  MyBadges,
  NewBadgeBody,
} from '@open-lms/contracts';
import {
  changeBadge,
  countBadgePeople,
  createBadge,
  deleteBadge,
  findBadge,
  giveBadge,
  listBadgePeople,
  listBadges,
  listMyBadges,
  takeBadgeBack,
  type BadgeOutcome,
  type BadgeRefusal,
  type BadgeRefused,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { encodeMemberCursor, memberPositionOf } from '../groups/cursor.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const BADGES = '/badges';
const BADGE = `${BADGES}/:id` as const;
const PERSON = `${BADGE}/people/:userId` as const;
// Whoever may change the company's settings.
const access = 'platform.manage';
const rules = peoplePolicy(access);
const limit = BADGE_LIMITS.badges;

const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);

const REFUSALS: Record<BadgeRefusal, () => ApiError> = {
  not_allowed: () => new ApiError('forbidden', 'You are not allowed to do this'),
  not_found: () => new ApiError('not_found', 'There is no such badge'),
  no_person: () => new ApiError('not_found', 'There is no such person'),
  too_many: conflict(`You can have up to ${limit} badges`, 'limit'),
  made_otherwise: conflict('This badge was made already, but not like this', 'body.key'),
  changed: conflict('Someone else changed this badge, so nothing was saved', 'body.revision'),
  no_goal: conflict('There is no such course or learning path', 'body.goal'),
  given: conflict('A badge that was given to somebody cannot be deleted', 'people'),
  inactive: conflict('Nobody gets this badge any more', 'active'),
  busy: conflict('Someone else is changing the badges right now. Try again.'),
};

function done(outcome: { ok: true } | BadgeRefused): null {
  if (!outcome.ok) {
    throw REFUSALS[outcome.refused]();
  }
  return null;
}

function badgeOr(outcome: BadgeOutcome): Badge {
  if (!outcome.ok) {
    throw REFUSALS[outcome.refused]();
  }
  return outcome.badge;
}

function registerList(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: BADGES,
    access,
    response: Badges,
    handler: async ({ principal }) => ({
      items: await listBadges(db(), principal.organisationId),
    }),
  });

  api.route({
    method: 'post',
    path: BADGES,
    access,
    body: NewBadgeBody,
    response: Badge,
    status: 201,
    handler: async ({ principal, requestId, body }) =>
      badgeOr(await createBadge(db(), actorOf(principal, requestId), rules, { ...body, limit })),
  });
}

function registerOne(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: BADGE,
    access,
    params: BadgeParams,
    response: Badge,
    handler: async ({ principal, params }) => {
      const badge = await findBadge(db(), principal.organisationId, params.id);
      return badgeOr(badge ? { ok: true, badge } : { ok: false, refused: 'not_found' });
    },
  });

  api.route({
    method: 'put',
    path: BADGE,
    access,
    params: BadgeParams,
    body: BadgeChangesBody,
    response: Badge,
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      return badgeOr(await changeBadge(db(), actor, rules, { ...body, id: params.id }));
    },
  });

  /** Only while nobody ever had it. */
  api.route({
    method: 'delete',
    path: BADGE,
    access,
    params: BadgeParams,
    query: BadgeSeen,
    response: z.null(),
    status: 204,
    handler: async ({ principal, requestId, params, query: { revision } }) => {
      const actor = actorOf(principal, requestId);
      return done(await deleteBadge(db(), actor, rules, { id: params.id, revision }));
    },
  });
}

function registerPeople(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: `${BADGE}/people`,
    access,
    params: BadgeParams,
    query: BadgePeopleQuery,
    response: BadgePeople,
    handler: async ({ principal: { organisationId }, params, query }) => {
      const of = { organisationId, badgeId: params.id };
      if (!(await findBadge(db(), organisationId, params.id))) {
        throw REFUSALS.not_found();
      }
      const after = await memberPositionOf(db(), organisationId, query.cursor);
      const [{ people, next }, total] = await Promise.all([
        listBadgePeople(db(), of, { limit: query.limit, after }),
        countBadgePeople(db(), of),
      ]);
      const items = people.map((one) => ({ ...one, givenAt: one.givenAt.toISOString() }));
      return { items, nextCursor: encodeMemberCursor(next), total };
    },
  });
}

/** An admin gives a badge, or takes it back. Asking twice is the same as asking once. */
function registerGiving(api: Api, db: () => Database): void {
  for (const [method, change] of [
    ['put', giveBadge],
    ['delete', takeBadgeBack],
  ] as const) {
    api.route({
      method,
      path: PERSON,
      access,
      params: BadgePersonParams,
      response: z.null(),
      status: 204,
      handler: async ({ principal, requestId, params }) => {
        const given = { badgeId: params.id, userId: params.userId };
        return done(await change(db(), actorOf(principal, requestId), rules, given));
      },
    });
  }
}

/** The badges of a company, for those who may change its settings, and those of the caller. */
export function registerBadgeRoutes(api: Api, db: () => Database): void {
  registerList(api, db);
  registerOne(api, db);
  registerPeople(api, db);
  registerGiving(api, db);
  api.route({
    method: 'get',
    path: '/me/badges',
    access: 'signed-in',
    response: MyBadges,
    handler: async ({ principal: { id: userId, organisationId } }) => ({
      items: (await listMyBadges(db(), { organisationId, userId })).map((badge) => ({
        ...badge,
        givenAt: badge.givenAt.toISOString(),
      })),
    }),
  });
}
