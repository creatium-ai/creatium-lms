import {
  ChangeEnrolmentBody,
  EnrolBody,
  EnrolledByHand,
  ENROLMENT_REVIEW_CHANGED,
  Enrolment,
  EnrolmentParams,
  RemoveEnrolmentQuery,
} from '@open-lms/contracts';
import {
  changeByHand,
  enrolByHand,
  removeByHand,
  type Database,
  type ChangeResult,
  type EnrolResult,
} from '@open-lms/db';
import { placeMayBeFree } from '../course-places/fill.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { noSuchCourse } from './course-shapes.js';
import { registerGiveCourses } from './give-courses.js';
import { askedDays, datesRefused, type DatesRefusal, toEnrolment } from './enrolment-dates.js';

const ACCESS = 'enrolments.manage';
const PATH = '/courses/:courseId/enrolments/:userId';

const REMOVAL_CONFLICT = {
  held_by_rule:
    'An enrollment rule keeps this person enrolled. Change the rule, or the group or unit they are in.',
  held_by_path:
    'A learning path keeps this person enrolled. Change the path, or who it is given to.',
};

function notRemoved(
  status: 'not_enrolled' | 'review_changed' | keyof typeof REMOVAL_CONFLICT,
): ApiError {
  if (status === 'not_enrolled') {
    return new ApiError('not_found', 'This person is not enrolled in this course');
  }
  if (status === 'review_changed') {
    const message = 'This enrollment changed. Review the learner again before removing them.';
    return new ApiError('conflict', message, [{ path: ENROLMENT_REVIEW_CHANGED, message }]);
  }
  return new ApiError('conflict', REMOVAL_CONFLICT[status]);
}

type NotEnrolled = Exclude<EnrolResult['status'], 'enrolled'> | DatesRefusal;

function notEnrolled(status: NotEnrolled): ApiError {
  switch (status) {
    case 'course_not_found':
      return noSuchCourse();
    case 'person_not_found':
      return new ApiError('not_found', 'There is no such person');
    case 'person_deactivated':
      return new ApiError('conflict', 'This person is deactivated and cannot be enrolled');
    default:
      return datesRefused(status);
  }
}

function notChanged(status: Exclude<ChangeResult['status'], 'changed'>): ApiError {
  if (status === 'not_enrolled') {
    return notRemoved(status);
  }
  return status === 'only_by_rule'
    ? new ApiError(
        'conflict',
        'An enrollment rule or a learning path gives this person the course. Change its due date.',
      )
    : datesRefused(status);
}

function registerChange(api: Api, db: () => Database): void {
  /**
   * Another due date or day access ends, or none, for one person. A due date of their own is for
   * someone enrolled by hand.
   */
  api.route({
    method: 'patch',
    path: PATH,
    access: ACCESS,
    params: EnrolmentParams,
    body: ChangeEnrolmentBody,
    response: Enrolment,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId, log }) => {
      const change = { ...params, ...askedDays(body) };
      const result = await changeByHand(db(), actorOf(principal, requestId), change);
      if (result.status !== 'changed') {
        throw notChanged(result.status);
      }
      if (change.end?.at) {
        await placeMayBeFree(db(), log, result.enrolment);
      }
      return toEnrolment(result.enrolment);
    },
  });
}

export function registerEnrolmentRoutes(api: Api, db: () => Database): void {
  registerChange(api, db);
  registerGiveCourses(api, db);

  /** Enrols one person into one course. Asking again changes nothing but the dates it names. */
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    params: EnrolmentParams,
    body: EnrolBody,
    response: EnrolledByHand,
    handler: async ({ principal, params, body, requestId }) => {
      const actor = actorOf(principal, requestId);
      const result = await enrolByHand(db(), actor, { ...params, ...askedDays(body) });
      if (result.status !== 'enrolled') {
        throw notEnrolled(result.status);
      }
      return { ...toEnrolment(result.enrolment), changed: result.changed };
    },
  });

  /**
   * Takes the course away from the person. What they did, and a completion, stay recorded.
   * While an enrolment rule or a learning path covers them they stay enrolled: the answer then has
   * `byHand` false.
   */
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    params: EnrolmentParams,
    query: RemoveEnrolmentQuery,
    response: Enrolment,
    errors: ['conflict', 'not_found'],
    handler: async ({ principal, params, query, requestId, log }) => {
      const result = await removeByHand(db(), actorOf(principal, requestId), params, query.review);
      if ('enrolment' in result) {
        await placeMayBeFree(db(), log, result.enrolment);
        return toEnrolment(result.enrolment);
      }
      throw notRemoved(result.status);
    },
  });
}
