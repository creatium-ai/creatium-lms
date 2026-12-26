import { Reminders, RemindersBody } from '@open-lms/contracts';
import {
  COURSE_DUE,
  countNotEmailed,
  findReminderSettings,
  saveReminderSettings,
  TEAM_LATE,
  type Database,
} from '@open-lms/db';
import { checkCanSend, sendProblem, type SendSetup } from '../course-emails/can-send.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const path = '/admin/reminders';
const policy = peoplePolicy(access);

/** Whether and when learners and managers get emails about due dates. */
export function registerReminderRoutes(api: Api, db: () => Database, setup: SendSetup): void {
  const describe = async (organisationId: string): Promise<Reminders> => ({
    ...(await findReminderSettings(db(), organisationId)),
    problem: sendProblem(setup),
    ...(await countNotEmailed(db(), organisationId, COURSE_DUE, TEAM_LATE)),
  });

  api.route({
    method: 'get',
    path,
    access,
    response: Reminders,
    handler: ({ principal }) => describe(principal.organisationId),
  });

  api.route({
    method: 'put',
    path,
    access,
    body: RemindersBody,
    response: Reminders,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body }) => {
      const actor = actorOf(principal, requestId);
      const result = await saveReminderSettings(db(), actor, policy, body, (before) => {
        // Either switch can be turned off even when mail is no longer set up.
        const stoppingManagers = before.enabled && before.managers && !body.managers;
        if (body.enabled && !stoppingManagers) {
          checkCanSend(setup);
        }
      });
      if (result === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      return describe(principal.organisationId);
    },
  });
}
