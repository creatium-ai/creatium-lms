import { AttemptParams, ChooseSessionBody, MySessions } from '@open-lms/contracts';
import { chooseSession, type Database, mySessions } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { REFUSED } from './learning-refusals.js';
import { toMySessions } from './session-shapes.js';

const PATH = '/me/attempts/:attemptId/sessions';

const NOT_CHOSEN = {
  ...REFUSED,
  not_session: () => new ApiError('conflict', 'This lesson is not a classroom session'),
  gone: () => new ApiError('conflict', 'This date can no longer be chosen'),
  full: () => new ApiError('conflict', 'This date is full'),
  done: () => new ApiError('conflict', 'This lesson is done already'),
};

/** The dates of one classroom session and my place on one. Nobody else's attempt exists here. */
export function registerMySessions(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    response: MySessions,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params }) => {
      const { organisationId, id: userId } = principal;
      const result = await mySessions(db(), { organisationId, userId, ...params });
      if (result.status !== 'found') {
        throw NOT_CHOSEN[result.status]();
      }
      return toMySessions(result);
    },
  });

  /** Signs me up for one date in place of the one I had, or gives mine up. */
  api.route({
    method: 'put',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    body: ChooseSessionBody,
    response: MySessions,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body }) => {
      const { organisationId, id: userId } = principal;
      const result = await chooseSession(db(), { organisationId, userId, ...params, ...body });
      if (result.status !== 'found') {
        throw NOT_CHOSEN[result.status]();
      }
      return toMySessions(result);
    },
  });
}
