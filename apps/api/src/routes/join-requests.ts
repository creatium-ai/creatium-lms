import {
  AnswerRequestsBody,
  AskedCourses,
  CourseParams,
  CourseRequests,
  JoinRulesEdit,
  JoinRulesNow,
  MAX_ASKED_COURSES,
  RequestsAnswered,
} from '@open-lms/contracts';
import {
  answerRequests,
  type Database,
  readAskedCourses,
  readCourseRequests,
  readJoinRules,
  saveJoinRules,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import type { Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { noSuchCourse } from './course-shapes.js';

const ACCESS = 'enrolments.manage';
const POLICY = peoplePolicy(ACCESS);
const RULES = '/courses/:courseId/join-rules';
const REQUESTS = '/courses/:courseId/join-requests';

function registerRules(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: RULES,
    access: ACCESS,
    params: CourseParams,
    response: JoinRulesNow,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params: { courseId } }) => {
      const rules = await readJoinRules(db(), { organisationId, courseId });
      if (!rules) {
        throw noSuchCourse();
      }
      return rules;
    },
  });

  /** Whether people ask first, and how many can have the course. Nobody loses it over this. */
  api.route({
    method: 'put',
    path: RULES,
    access: ACCESS,
    params: CourseParams,
    body: JoinRulesEdit,
    response: JoinRulesNow,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId }) => {
      const actor = actorOf(principal, requestId);
      const saved = await saveJoinRules(db(), actor, { ...params, ...body });
      if (!saved) {
        throw noSuchCourse();
      }
      if (saved === 'changed_meanwhile') {
        throw changedMeanwhile('how people join this course', ['askFirst', 'places']);
      }
      return saved;
    },
  });
}

function notAnswered(status: 'not_allowed' | 'not_found' | 'busy'): ApiError {
  if (status === 'not_allowed') {
    return refusalOf(status);
  }
  return status === 'not_found'
    ? noSuchCourse()
    : new ApiError('conflict', 'Another change is being made right now. Try again.');
}

/** Where somebody waits for a yes, in any course. */
function registerAsked(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/courses/join-requests',
    access: ACCESS,
    response: AskedCourses,
    handler: ({ principal: { organisationId } }) =>
      readAskedCourses(db(), { organisationId, limit: MAX_ASKED_COURSES }),
  });
}

/** How people who do not have a course get it: who asked for it, and who waits for a place. */
export function registerJoinRequestRoutes(api: Api, db: () => Database): void {
  registerRules(api, db);
  registerAsked(api, db);

  api.route({
    method: 'get',
    path: REQUESTS,
    access: ACCESS,
    params: CourseParams,
    response: CourseRequests,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params: { courseId } }) => {
      const found = await readCourseRequests(db(), { organisationId, courseId });
      if (!found) {
        throw noSuchCourse();
      }
      return found;
    },
  });

  /**
   * Approves or declines some of them. Who is approved while the course is full goes on the
   * waitlist; who is approved from the waitlist gets the course all the same.
   */
  api.route({
    method: 'post',
    path: `${REQUESTS}/answer`,
    access: ACCESS,
    params: CourseParams,
    body: AnswerRequestsBody,
    response: RequestsAnswered,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId }) => {
      const answer = { ...params, ...body, ids: [...new Set(body.ids)] };
      const result = await answerRequests(db(), actorOf(principal, requestId), POLICY, answer);
      if (typeof result === 'string') {
        throw notAnswered(result);
      }
      return result;
    },
  });
}
