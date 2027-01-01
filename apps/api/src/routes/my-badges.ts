import { BadgePage, BadgeParams, MyBadges } from '@open-lms/contracts';
import { closeBadgePage, listMyBadges, openBadgePage, type Database } from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { newLinkSecret } from '../invites/link.js';
import { actorOf } from '../people/answer.js';

// The id in it is that of the badge as the caller was given it.
const PAGE = '/me/badges/:id/page';

const notFound = (): ApiError => new ApiError('not_found', 'There is no such badge');
const noName = (): ApiError =>
  new ApiError('conflict', 'The page shows your name, and you have not given one yet', [
    { path: 'name', message: 'missing' },
  ]);

function registerPage(api: Api, db: () => Database): void {
  /** Turns the public page on. Asking twice is the same as asking once. */
  api.route({
    method: 'post',
    path: PAGE,
    access: 'signed-in',
    params: BadgeParams,
    response: BadgePage,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params }) => {
      const asked = { awardId: params.id, key: newLinkSecret().value };
      const page = await openBadgePage(db(), actorOf(principal, requestId), asked);
      if (typeof page === 'string') {
        throw page === 'no_name' ? noName() : notFound();
      }
      return page;
    },
  });

  /** Turns it off, and its address for good. */
  api.route({
    method: 'delete',
    path: PAGE,
    access: 'signed-in',
    params: BadgeParams,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params }) => {
      if ((await closeBadgePage(db(), actorOf(principal, requestId), params.id)) === 'not_found') {
        throw notFound();
      }
      return null;
    },
  });
}

// Every route acts on the caller only: whose badge it is comes from the token.
export function registerMyBadgeRoutes(api: Api, db: () => Database): void {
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
  registerPage(api, db);
}
