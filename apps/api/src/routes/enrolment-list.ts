import {
  AssignFileQuery,
  ENROLMENT_LIST_TYPE,
  EnrolmentListCheckResponse,
  EnrolmentListResponse,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { checkList } from '../enrolment-list/check.js';
import { saveList } from '../enrolment-list/save.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const ACCESS = 'enrolments.manage';

/**
 * The list another system keeps of who is in which course, in two steps that take the same file:
 * what it would do, and doing it. What someone in the LMS gave is never taken away by it.
 */
export function registerEnrolmentList(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/enrolments/list/check',
    access: ACCESS,
    rawBody: ENROLMENT_LIST_TYPE,
    response: EnrolmentListCheckResponse,
    errors: ['payload_too_large'],
    handler: ({ principal, raw }) => checkList(db(), principal.organisationId, raw),
  });

  api.route({
    method: 'post',
    path: '/enrolments/list',
    access: ACCESS,
    query: AssignFileQuery,
    rawBody: ENROLMENT_LIST_TYPE,
    response: EnrolmentListResponse,
    errors: ['payload_too_large', 'conflict'],
    handler: ({ principal, requestId, query, raw, log }) =>
      saveList({ db: db(), log }, { ...query, actor: actorOf(principal, requestId) }, raw),
  });
}
