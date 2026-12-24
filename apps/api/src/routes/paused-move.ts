import { PausedMove } from '@open-lms/contracts';
import { cancelPausedMove, readPausedMove, type Database } from '@open-lms/db';
import { type Express } from 'express';
import { z } from 'zod';
import { signInNotWired } from '../auth/authenticate.js';
import { forPausedCompany } from '../auth/paused-company.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { createApi, type Api, type Authenticate } from '../http/route.js';
import { movePauseHours } from '../move/settings.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const PATH = '/admin/paused-move';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);

const notPaused = () => new ApiError('not_found', 'This LMS is not paused for a move any more');

function cancelRoute(api: Api, db: () => Database): void {
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId }) => {
      const result = await cancelPausedMove(db(), actorOf(principal, requestId), policy);
      if (result === 'not_allowed') {
        throw new ApiError('forbidden', 'You are not allowed to do this');
      }
      if (result === 'nothing') {
        throw notPaused();
      }
      return null;
    },
  });
}

/**
 * What an admin can do while the company is paused: see the move, and cancel it. These routes have
 * a sign-in of their own, because the usual one lets nobody into a closed company.
 */
export function registerPausedMoveRoutes(
  app: Express,
  db: () => Database,
  authenticate: Authenticate = signInNotWired,
  log: Log,
): void {
  if (process.env.MOVE_OUT !== 'true') {
    return;
  }
  const api = createApi(app, forPausedCompany(authenticate), log);
  const pauseHours = movePauseHours(process.env);
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: PausedMove,
    errors: ['not_found'],
    handler: async ({ principal }) => {
      const move = await readPausedMove(db(), principal.organisationId, pauseHours);
      if (!move) {
        throw notPaused();
      }
      return { ...move, opensAt: move.opensAt.toISOString() };
    },
  });
  cancelRoute(api, db);
}
