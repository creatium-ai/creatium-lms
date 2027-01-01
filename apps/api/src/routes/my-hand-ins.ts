import { AttemptParams, HandInWorkBody, MyHandIns } from '@open-lms/contracts';
import { type Database, handInWork, myHandIns } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { ownAttempt } from '../learning/own-attempt.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { toMyHandIns, toWork } from './hand-in-shapes.js';
import { REFUSED } from './learning-refusals.js';
import { registerMyHandInFiles } from './my-hand-in-files.js';

const PATH = '/me/attempts/:attemptId/hand-ins';

const NOT_HANDED_IN = {
  ...REFUSED,
  not_assignment: () => new ApiError('conflict', 'This lesson is not an assignment'),
  handed_in: () =>
    new ApiError('conflict', 'This assignment changed just now, so nothing was handed in'),
};

/** What I handed in for one assignment. An attempt of anyone else does not exist here. */
export function registerMyHandIns(api: Api, db: () => Database): void {
  registerMyHandInFiles(api, db);
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    response: MyHandIns,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params }) => {
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const result = await myHandIns(db(), { ...params, ...mine });
      if (result.status !== 'found') {
        throw NOT_HANDED_IN[result.status]();
      }
      return toMyHandIns(result);
    },
  });

  /** Hands in a first version, or a new one after changes were asked for. */
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    body: HandInWorkBody,
    response: MyHandIns,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, log }) => {
      const { id, files } = body;
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const sent = { ...params, ...mine, id, files, ...toWork(body.work) };
      const result = await handInWork(db(), sent);
      if (result.status !== 'handed_in_now') {
        throw NOT_HANDED_IN[result.status]();
      }
      await afterLearning(log, result.attempt?.events, giveNextIn(db()));
      return toMyHandIns(result);
    },
  });
}
