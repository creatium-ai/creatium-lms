import {
  ChangeCourseGroupBody,
  CourseGroupMade,
  CourseGroupParams,
  CourseGroups,
  CourseParams,
  CoursePeople,
  CoursePeopleQuery,
  DeleteCourseGroupQuery,
  NewCourseGroupBody,
  SplitCourseBody,
  SplitCourseQuery,
  SplitPreview,
} from '@open-lms/contracts';
import {
  addCourseGroups,
  changeCourseGroup,
  deleteCourseGroup,
  listCourseGroups,
  listCoursePeople,
  splitCourse,
  wholeOrganisation,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { encodeMemberCursor, memberPositionOf } from '../groups/cursor.js';
import { overUnits, type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { orRefused } from './course-groups-refused.js';
import { registerCourseGroupSetRoutes } from './course-group-sets.js';
import { noSuchCourse } from './course-shapes.js';

const GROUPS = '/courses/:courseId/groups';
const ONE = `${GROUPS}/:groupId`;
const SPLIT = '/courses/:courseId/group-split';
/** Who may say who is in the course may say who is in its groups. */
const CHANGE = 'enrolments.manage';

type Db = () => Database;

function courseOr<T>(value: T | undefined): T {
  if (value === undefined) {
    throw noSuchCourse();
  }
  return value;
}

function registerReading(api: Api, db: Db): void {
  /** The groups and sets of a course, each with how many people of them the reader may see. */
  api.route({
    method: 'get',
    path: GROUPS,
    access: overUnits('progress.read'),
    params: CourseParams,
    response: CourseGroups,
    errors: ['not_found'],
    handler: async ({ scope, params }) =>
      courseOr(await listCourseGroups(db(), scope, params.courseId)),
  });

  /** The people in a course by name, to choose from for a group. */
  api.route({
    method: 'get',
    path: '/courses/:courseId/group-people',
    access: CHANGE,
    params: CourseParams,
    query: CoursePeopleQuery,
    response: CoursePeople,
    errors: ['not_found'],
    handler: async ({ principal, params, query }) => {
      const { organisationId } = principal;
      const after = await memberPositionOf(db(), organisationId, query.cursor);
      const key = { organisationId, courseId: params.courseId, groupId: query.groupId };
      const filter = { search: query.q, limit: query.limit, after };
      const { people, next } = courseOr(await listCoursePeople(db(), key, filter));
      return { items: people, nextCursor: encodeMemberCursor(next) };
    },
  });
}

function registerChanging(api: Api, db: Db): void {
  api.route({
    method: 'post',
    path: GROUPS,
    access: CHANGE,
    params: CourseParams,
    body: NewCourseGroupBody,
    response: CourseGroupMade,
    status: 201,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      const [id] = await orRefused(addCourseGroups(db(), actor, params.courseId, [body]));
      return { id };
    },
  });

  /** A new name, people in and people out. All of it is saved, or nothing. */
  api.route({
    method: 'patch',
    path: ONE,
    access: CHANGE,
    params: CourseGroupParams,
    body: ChangeCourseGroupBody,
    response: CourseGroupMade,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      await orRefused(changeCourseGroup(db(), actor, params, body));
      return { id: params.groupId };
    },
  });

  registerDeleting(api, db);
}

function registerDeleting(api: Api, db: Db): void {
  /** Deletes the group. Its people stay in the course. */
  api.route({
    method: 'delete',
    path: ONE,
    access: CHANGE,
    params: CourseGroupParams,
    query: DeleteCourseGroupQuery,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, query }) => {
      const actor = actorOf(principal, requestId);
      await orRefused(deleteCourseGroup(db(), actor, params, query.people));
      return null;
    },
  });
}

function registerSplit(api: Api, db: Db): void {
  /** Shows how everyone in the course would be split. It saves nothing. */
  api.route({
    method: 'get',
    path: SPLIT,
    access: CHANGE,
    params: CourseParams,
    query: SplitCourseQuery,
    response: SplitPreview,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, query }) => {
      const key = { organisationId: principal.organisationId, courseId: params.courseId };
      return { groups: courseOr(await orRefused(splitCourse(db(), key, query.into))) };
    },
  });

  /** Makes the groups as the preview showed them, and answers with all groups of the course. */
  api.route({
    method: 'post',
    path: SPLIT,
    access: CHANGE,
    params: CourseParams,
    body: SplitCourseBody,
    response: CourseGroups,
    status: 201,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { courseId }, body }) => {
      await orRefused(addCourseGroups(db(), actorOf(principal, requestId), courseId, body.groups));
      const everyone = wholeOrganisation(principal.organisationId);
      return courseOr(await listCourseGroups(db(), everyone, courseId));
    },
  });
}

export function registerCourseGroupRoutes(api: Api, db: Db): void {
  registerReading(api, db);
  registerChanging(api, db);
  registerSplit(api, db);
  registerCourseGroupSetRoutes(api, db);
}
