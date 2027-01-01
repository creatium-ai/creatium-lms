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
import { scopeOf } from '../http/access.js';
import { type Api, changesOverUnits } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { orRefused } from './course-groups-refused.js';
import { noSuchCourse } from './course-shapes.js';

const SETS = '/courses/:courseId/group-sets';
const ONE = `${SETS}/:setId`;
const CHANGE = 'enrolments.manage';
/** Everyone's progress, by another role than that of an auditor. */
const SEES_ALL = changesOverUnits('progress.read');

/** Several groups of a course under one name. */
export function registerCourseGroupSetRoutes(api: Api, db: () => Database): void {
  /**
   * For who writes the lessons: the sets by name, and no name of who is in them. How many have no
   * group says something of people the author may not see, so it needs the right to see progress.
   */
  api.route({
    method: 'get',
    path: SETS,
    access: 'courses.manage',
    params: CourseParams,
    response: GroupSetChoices,
    errors: ['not_found'],
    handler: async ({ principal, params: { courseId } }) => {
      const { organisationId } = principal;
      const counted = scopeOf(principal, SEES_ALL)?.units === 'all';
      const items = await groupSetChoices(db(), { organisationId, courseId }, { counted });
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
