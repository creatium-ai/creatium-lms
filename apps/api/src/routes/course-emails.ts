import { CourseEmails, CourseEmailsBody } from '@open-lms/contracts';
import {
  COURSE_ASSIGNED,
  countNotEmailed,
  courseEmailsOn,
  turnCourseEmails,
  type Database,
} from '@open-lms/db';
import { checkCanSend, sendProblem, type SendSetup } from '../course-emails/can-send.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const path = '/admin/course-emails';
const policy = peoplePolicy(access);

/** Whether learners get an email about a new course. */
export function registerCourseEmailRoutes(api: Api, db: () => Database, setup: SendSetup): void {
  const describe = async (organisationId: string): Promise<CourseEmails> => ({
    enabled: await courseEmailsOn(db(), organisationId),
    problem: sendProblem(setup),
    ...(await countNotEmailed(db(), organisationId, COURSE_ASSIGNED)),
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
      const result = await turnCourseEmails(db(), actor, policy, enabled);
      if (result === 'not_allowed') {
        throw refusalOf(result);
      }
      if (result === 'busy') {
        throw new ApiError(
          'conflict',
          'Courses are being given to people right now. Nothing was saved. Try again.',
        );
      }
      return describe(principal.organisationId);
    },
  });
}
