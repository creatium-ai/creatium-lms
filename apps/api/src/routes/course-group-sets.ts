import {
  ChangeCourseGroupSetBody,
  CourseGroupMade,
  CourseGroupSetParams,
  CourseParams,
  GroupSetChoices,
  NewCourseGroupSetBody,
} from '@open-lms/contracts';
import {
  addCourseGroupSet,
  changeCourseGroupSet,
  deleteCourseGroupSet,
  type Database,
  groupSetChoices,
} from '@open-lms/db';
import { z } from 'zod';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { orRefused } from './course-groups-refused.js';
import { noSuchCourse } from './course-shapes.js';

const SETS = '/courses/:courseId/group-sets';
const ONE = `${SETS}/:setId`;
const CHANGE = 'enrolments.manage';

/** Several groups of a course under one name. */
export function registerCourseGroupSetRoutes(api: Api, db: () => Database): void {
  /** For who writes the lessons: the sets by name, and no name of who is in them. */
  api.route({
    method: 'get',
    path: SETS,
    access: 'courses.manage',
    params: CourseParams,
    response: GroupSetChoices,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params: { courseId } }) => {
      const items = await groupSetChoices(db(), { organisationId, courseId });
      if (!items) {
        throw noSuchCourse();
      }
      return { items };
    },
  });
  api.route({
    method: 'post',
    path: SETS,
    access: CHANGE,
    params: CourseParams,
    body: NewCourseGroupSetBody,
    response: CourseGroupMade,
    status: 201,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      return { id: await orRefused(addCourseGroupSet(db(), actor, params.courseId, body)) };
    },
  });
  registerOneSet(api, db);
}

function registerOneSet(api: Api, db: () => Database): void {
  api.route({
    method: 'patch',
    path: ONE,
    access: CHANGE,
    params: CourseGroupSetParams,
    body: ChangeCourseGroupSetBody,
    response: CourseGroupMade,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      await orRefused(changeCourseGroupSet(db(), actorOf(principal, requestId), params, body));
      return { id: params.setId };
    },
  });

  /** Takes the name away. The groups and their people stay. */
  api.route({
    method: 'delete',
    path: ONE,
    access: CHANGE,
    params: CourseGroupSetParams,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params }) => {
      await orRefused(deleteCourseGroupSet(db(), actorOf(principal, requestId), params));
      return null;
    },
  });
}
