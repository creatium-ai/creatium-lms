import {
  AnswerTeamRequestBody,
  CourseRequestSettings,
  TeamRequestAnswered,
  TeamRequestParams,
  TeamRequests,
} from '@open-lms/contracts';
import {
  answerTeamRequest,
  type Database,
  letManagersAnswer,
  managersAnswerRequests,
  readTeamRequests,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const SETTING = '/admin/course-requests';
const SETUP = 'platform.manage';
const POLICY = peoplePolicy(SETUP);
const MINE = '/me/team-requests';

const busy = () =>
  new ApiError('conflict', 'Another change is being made right now. Nothing was saved. Try again.');

/** Whether direct managers answer, which an admin of the company picks. */
function registerSetting(api: Api, db: () => Database): void {
  const now = async (organisationId: string): Promise<CourseRequestSettings> => ({
    managersAnswer: await managersAnswerRequests(db(), organisationId),
  });

  api.route({
    method: 'get',
    path: SETTING,
    access: SETUP,
    response: CourseRequestSettings,
    handler: ({ principal }) => now(principal.organisationId),
  });

  api.route({
    method: 'put',
    path: SETTING,
    access: SETUP,
    body: CourseRequestSettings,
    response: CourseRequestSettings,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body: { managersAnswer } }) => {
      const actor = actorOf(principal, requestId);
      const result = await letManagersAnswer(db(), actor, POLICY, managersAnswer);
      if (result === 'not_allowed') {
        throw refusalOf(result);
      }
      if (result === 'busy') {
        throw busy();
      }
      return now(principal.organisationId);
    },
  });
}

/** The requests for a course of the people who report to the caller. Being the manager is enough. */
export function registerTeamRequestRoutes(api: Api, db: () => Database): void {
  registerSetting(api, db);

  api.route({
    method: 'get',
    path: MINE,
    access: 'signed-in',
    response: TeamRequests,
    handler: ({ principal }) => readTeamRequests(db(), principal),
  });

  /** One that is answered, taken back or somebody else's to answer is not found. */
  api.route({
    method: 'post',
    path: `${MINE}/:requestId/answer`,
    access: 'signed-in',
    params: TeamRequestParams,
    body: AnswerTeamRequestBody,
    response: TeamRequestAnswered,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId }) => {
      const answer = { ...params, ...body };
      const status = await answerTeamRequest(db(), actorOf(principal, requestId), answer);
      if (status === 'not_allowed') {
        throw refusalOf(status);
      }
      if (status === 'busy') {
        throw busy();
      }
      if (status === 'gone') {
        throw new ApiError('not_found', 'There is no such request to answer');
      }
      return { status };
    },
  });
}
