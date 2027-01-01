import {
  MessageReportParams,
  MessageReports,
  MessageSettings,
  MessageSettingsBody,
} from '@open-lms/contracts';
import {
  closeMessageReport,
  countMessageReports,
  getMessageSettings,
  listMessageReports,
  updateMessageSettings,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const policy = peoplePolicy(access);
const PATH = '/admin/messages';
const REPORTS = `${PATH}/reports`;

type UseDb = () => Database;
const NOT_ALLOWED = 'not_allowed';

function registerSwitch(api: Api, db: UseDb): void {
  const withReports = async (
    principal: Principal,
    settings: { enabled: boolean; version: number },
  ) => ({ ...settings, reports: await countMessageReports(db(), principal) });

  api.route({
    method: 'get',
    path: PATH,
    access,
    response: MessageSettings,
    handler: async ({ principal }) =>
      withReports(principal, await getMessageSettings(db(), principal.organisationId)),
  });

  api.route({
    method: 'put',
    path: PATH,
    access,
    body: MessageSettingsBody,
    response: MessageSettings,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body }) => {
      const actor = actorOf(principal, requestId);
      const result = await updateMessageSettings(db(), actor, policy, body);
      if (result.status === 'updated') {
        return withReports(principal, result.settings);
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
    response: MessageReports,
    handler: async ({ principal, requestId }) => ({
      items: await listMessageReports(db(), actorOf(principal, requestId)),
    }),
  });

  api.route({
    method: 'delete',
    path: `${REPORTS}/:id`,
    access,
    params: MessageReportParams,
    response: z.undefined(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params }) => {
      const actor = actorOf(principal, requestId);
      const outcome = await closeMessageReport(db(), actor, policy, params.id);
      if (outcome === 'closed') {
        return undefined;
      }
      throw outcome === NOT_ALLOWED
        ? refusalOf(outcome)
        : new ApiError(outcome, 'There is no such report');
    },
  });
}

/**
 * All an admin has of messages: the switch, and what somebody reported. There is no route that
 * reads a conversation for anybody but the two in it.
 */
export function registerMessageAdmin(api: Api, db: UseDb): void {
  registerSwitch(api, db);
  registerReports(api, db);
}
