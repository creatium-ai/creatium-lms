import {
  ChangeEnrolmentBody,
  EnrolBody,
  EnrolledByHand,
  Enrolment,
  EnrolmentParams,
  type OwnDueDate,
} from '@open-lms/contracts';
import {
  changeOwnDue,
  enrolByHand,
  removeByHand,
  type Database,
  type EnrolResult,
  type OwnDueResult,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { duePassed, noSuchCourse, toEnrolment } from './course-shapes.js';

const ACCESS = 'enrolments.manage';
const PATH = '/courses/:courseId/enrolments/:userId';

const HELD_BY = {
  held_by_rule:
    'An enrollment rule keeps this person enrolled. Change the rule, or the group or unit they are in.',
  held_by_path:
    'A learning path keeps this person enrolled. Change the path, or who it is given to.',
};

const notRemoved = (status: 'not_enrolled' | keyof typeof HELD_BY): ApiError =>
  status === 'not_enrolled'
    ? new ApiError('not_found', 'This person is not enrolled in this course')
    : new ApiError('conflict', HELD_BY[status]);

const dueAtOf = (due: OwnDueDate): Date | null => (due.kind === 'none' ? null : new Date(due.at));

type NotEnrolled = Exclude<EnrolResult['status'], 'enrolled'> | 'due_passed';

function notEnrolled(status: NotEnrolled): ApiError {
  switch (status) {
    case 'due_passed':
      return duePassed();
    case 'course_not_found':
      return noSuchCourse();
    case 'person_not_found':
      return new ApiError('not_found', 'There is no such person');
    default:
      return new ApiError('conflict', 'This person is deactivated and cannot be enrolled');
  }
}

function dueNotChanged(status: Exclude<OwnDueResult['status'], 'changed'>): ApiError {
  if (status === 'due_passed') {
    return duePassed();
  }
  return status === 'only_by_rule'
    ? new ApiError(
        'conflict',
        'An enrollment rule or a learning path gives this person the course. Change its due date.',
      )
    : notRemoved(status);
}

function registerOwnDue(api: Api, db: () => Database): void {
  /** Another due date, or none, for one person who was enrolled by hand. */
  api.route({
    method: 'patch',
    path: PATH,
    access: ACCESS,
    params: EnrolmentParams,
    body: ChangeEnrolmentBody,
    response: Enrolment,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId }) => {
      const change = { ...params, dueAt: dueAtOf(body.due) };
      const result = await changeOwnDue(db(), actorOf(principal, requestId), change);
      if (result.status !== 'changed') {
        throw dueNotChanged(result.status);
      }
      return toEnrolment(result.enrolment);
    },
  });
}

export function registerEnrolmentRoutes(api: Api, db: () => Database): void {
  registerOwnDue(api, db);

  /** Enrols one person into one course. Asking again changes nothing but a due date it names. */
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    params: EnrolmentParams,
    body: EnrolBody,
    response: EnrolledByHand,
    handler: async ({ principal, params, body, requestId }) => {
      const dueAt = body.due && dueAtOf(body.due);
      const actor = actorOf(principal, requestId);
      const result = await enrolByHand(db(), actor, { ...params, dueAt });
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
    response: Enrolment,
    handler: async ({ principal, params, requestId }) => {
      const result = await removeByHand(db(), actorOf(principal, requestId), params);
      if ('enrolment' in result) {
        return toEnrolment(result.enrolment);
      }
      throw notRemoved(result.status);
    },
  });
}
