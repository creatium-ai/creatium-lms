import { Reminders, RemindersBody } from '@open-lms/contracts';
import {
  COURSE_DUE,
  countNotEmailed,
  findReminderSettings,
  saveReminderSettings,
  type Database,
} from '@open-lms/db';
import { checkCanSend, sendProblem, type SendSetup } from '../course-emails/can-send.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const path = '/admin/reminders';
const policy = peoplePolicy(access);

// The path tells it apart from an LMS that cannot send email.
const changedMeanwhile = () =>
  new ApiError('conflict', 'The reminders were changed meanwhile, so nothing was saved', [
    { path: 'was', message: 'This is no longer how the reminders are set' },
  ]);

/** Whether and when learners get an email about the due date of a course. */
export function registerReminderRoutes(api: Api, db: () => Database, setup: SendSetup): void {
  const describe = async (organisationId: string): Promise<Reminders> => ({
    ...(await findReminderSettings(db(), organisationId)),
    problem: sendProblem(setup),
    ...(await countNotEmailed(db(), organisationId, COURSE_DUE)),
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
    handler: async ({ principal, requestId, body: { was, ...to } }) => {
      // Turning them off always works.
      if (to.enabled) {
        checkCanSend(setup);
      }
      const actor = actorOf(principal, requestId);
      const result = await saveReminderSettings(db(), actor, policy, { to, was });
      if (result !== 'saved') {
        throw result === 'not_allowed' ? refusalOf(result) : changedMeanwhile();
      }
      return describe(principal.organisationId);
    },
  });
}
