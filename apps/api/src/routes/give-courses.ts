import {
  GiveCoursesBody,
  GiveCoursesCheckBody,
  GiveCoursesCheckResponse,
  GiveCoursesResponse,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { saveChoice } from '../give-courses/save.js';
import { weighChoice } from '../give-courses/weigh.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const ACCESS = 'enrolments.manage';

/**
 * Several courses for several people, in two steps that take the same choice: what it would do, and
 * doing it. Whoever has a course already keeps it as it is.
 */
export function registerGiveCourses(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/enrolments/several/check',
    access: ACCESS,
    body: GiveCoursesCheckBody,
    response: GiveCoursesCheckResponse,
    handler: async ({ principal, body }) =>
      (await weighChoice(db(), principal.organisationId, body)).answer,
  });

  api.route({
    method: 'post',
    path: '/enrolments/several',
    access: ACCESS,
    body: GiveCoursesBody,
    response: GiveCoursesResponse,
    errors: ['conflict'],
    handler: ({ principal, requestId, body, log }) =>
      saveChoice({ db: db(), log }, actorOf(principal, requestId), body),
  });
}
