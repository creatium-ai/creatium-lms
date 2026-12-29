import { z } from 'zod';
import {
  Assignment,
  AssignmentParams,
  AssignmentSaved,
  AssignmentsPage,
  AssignmentsQuery,
  ChangeAssignmentBody,
  DeleteAssignmentDueQuery,
  NewAssignmentBody,
  PathParams,
} from '@open-lms/contracts';
import {
  changeAssignmentDue,
  createAssignment,
  deleteAssignment,
  listAssignments,
  type AssignResult,
  type Database,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { EnrolmentListKey } from './course-shapes.js';
import { deleteDueMoved, dueMoved } from './due-errors.js';
import { noSuchPath, toAssignment } from './path-shapes.js';

// The permission enrolment rules need: giving a path enrols people.
const ACCESS = 'enrolments.manage';
const ASSIGNMENTS = '/learning-paths/:pathId/assignments';
const ONE = `${ASSIGNMENTS}/:assignmentId`;

const noSuchAssignment = () =>
  new ApiError('not_found', 'There is no such assignment of this learning path');
const duePassed = () =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    { path: 'body.due.at', message: 'The due date has to be later than now' },
  ]);

const NOT_CHANGED = { not_found: noSuchAssignment, due_passed: duePassed, due_moved: dueMoved };

function notAssigned(result: Exclude<AssignResult, { assignment: unknown }>): ApiError {
  switch (result.status) {
    case 'path_not_found':
      return noSuchPath();
    case 'target_not_found':
      return new ApiError('not_found', 'There is no such person, group or unit');
    case 'person_deactivated':
      return new ApiError('conflict', 'This person is deactivated and cannot be given a path');
    case 'differs':
      return new ApiError(
        'conflict',
        `They have this path already, with another due date. Change assignment ${result.id}.`,
      );
    default:
      return duePassed();
  }
}

function registerList(api: Api, db: () => Database): void {
  /** Who the path is given to, newest first. */
  api.route({
    method: 'get',
    path: ASSIGNMENTS,
    access: ACCESS,
    params: PathParams,
    query: AssignmentsQuery,
    response: AssignmentsPage,
    errors: ['not_found'],
    handler: async ({ principal, params, query }) => {
      const page = await listAssignments(db(), {
        ...params,
        organisationId: principal.organisationId,
        after: decodeCursor(EnrolmentListKey, query.cursor),
        limit: query.limit,
      });
      if (!page) {
        throw noSuchPath();
      }
      return { items: page.items.map(toAssignment), nextCursor: encodeCursor(page.next) };
    },
  });
}

function registerCreate(api: Api, db: () => Database): void {
  /**
   * Gives the path to a person, a group, a unit or everyone, and enrols whoever that covers
   * before answering. From then on people get and lose the path as they come to match or stop to.
   */
  api.route({
    method: 'post',
    path: ASSIGNMENTS,
    access: ACCESS,
    params: PathParams,
    body: NewAssignmentBody,
    response: AssignmentSaved,
    status: (saved) => (saved.created ? 201 : 200),
    statuses: [201, 200],
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body, log }) => {
      const actor = actorOf(principal, requestId);
      const result = await createAssignment(db(), actor, { ...params, ...body });
      if (!('assignment' in result)) {
        throw notAssigned(result);
      }
      const created = result.status === 'created';
      if (created) {
        const { id: assignmentId } = result.assignment;
        log({ level: 'info', msg: 'learning path assigned', pathId: params.pathId, assignmentId });
      }
      return { ...toAssignment(result.assignment), created };
    },
  });
}

function registerRedate(api: Api, db: () => Database): void {
  /** A new due date for everyone the assignment covers. */
  api.route({
    method: 'patch',
    path: ONE,
    access: ACCESS,
    params: AssignmentParams,
    body: ChangeAssignmentBody,
    response: Assignment,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body, log }) => {
      const actor = actorOf(principal, requestId);
      const result = await changeAssignmentDue(db(), actor, { ...params, ...body });
      if (result.status !== 'changed') {
        throw NOT_CHANGED[result.status]();
      }
      if (!result.unchanged) {
        log({ level: 'info', msg: 'learning path due date changed', ...params });
      }
      return toAssignment(result.assignment);
    },
  });
}

export function registerPathAssignmentRoutes(api: Api, db: () => Database): void {
  registerList(api, db);
  registerCreate(api, db);
  registerRedate(api, db);

  /** Takes the path from those only this assignment gave it to. What they did stays recorded. */
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: AssignmentParams,
    query: DeleteAssignmentDueQuery,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, query, log }) => {
      const request = { ...params, ...(query.dueWas && { dueWas: query.dueWas }) };
      const result = await deleteAssignment(db(), actorOf(principal, requestId), request);
      if (result === 'not_found') {
        throw noSuchAssignment();
      }
      if (result === 'due_moved') {
        throw deleteDueMoved();
      }
      log({ level: 'info', msg: 'learning path unassigned', ...params });
      return null;
    },
  });
}
