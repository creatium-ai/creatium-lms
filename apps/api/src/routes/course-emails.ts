import { CourseEmails, CourseEmailsBody } from '@open-lms/contracts';
import { countNotEmailed, courseEmailsOn, turnCourseEmails, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type InviteSetup } from '../invites/setup.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const path = '/admin/course-emails';
const policy = peoplePolicy(access);
type Setup = Pick<InviteSetup, 'mailer' | 'webOrigin'>;

function problemOf({ mailer, webOrigin }: Setup): CourseEmails['problem'] {
  if (!mailer.configured) {
    return 'no_email';
  }
  return webOrigin === undefined ? 'no_web_address' : null;
}

function checkCanSend(setup: Setup): void {
  const problem = problemOf(setup);
  if (problem) {
    throw new ApiError('conflict', 'This LMS cannot send these emails yet', [
      { path: 'problem', message: problem },
    ]);
  }
}

/** Whether learners get an email about a new course. */
export function registerCourseEmailRoutes(api: Api, db: () => Database, setup: Setup): void {
  const describe = async (organisationId: string): Promise<CourseEmails> => ({
    enabled: await courseEmailsOn(db(), organisationId),
    problem: problemOf(setup),
    ...(await countNotEmailed(db(), organisationId)),
  });

  api.route({
    method: 'get',
    path,
    access,
    response: CourseEmails,
    handler: ({ principal }) => describe(principal.organisationId),
  });

  api.route({
    method: 'put',
    path,
    access,
    body: CourseEmailsBody,
    response: CourseEmails,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body: { enabled } }) => {
      // Turning them off always works.
      if (enabled) {
        checkCanSend(setup);
      }
      const actor = actorOf(principal, requestId);
      if ((await turnCourseEmails(db(), actor, policy, enabled)) === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      return describe(principal.organisationId);
    },
  });
}
