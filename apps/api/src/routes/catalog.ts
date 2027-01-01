import {
  CatalogSettings,
  CatalogEdit,
  CourseParams,
  CourseCatalog,
  CatalogJoined,
  CatalogTakenBack,
  PageQuery,
} from '@open-lms/contracts';
import {
  type Database,
  readCatalogSetting,
  saveCatalogSetting,
  myCatalog,
  joinListedCourse,
  takeBackRequest,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import type { Api } from '../http/route.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { actorOf } from '../people/answer.js';
import { CourseListKey, noSuchCourse } from './course-shapes.js';

const PATH = '/courses/:courseId/catalog';
function policies(api: Api, db: () => Database) {
  api.route({
    method: 'get',
    path: PATH,
    access: 'enrolments.manage',
    params: CourseParams,
    response: CatalogSettings,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const result = await readCatalogSetting(db(), {
        organisationId: principal.organisationId,
        courseId: params.courseId,
      });
      if (!result) {
        throw noSuchCourse();
      }
      return result;
    },
  });
}

function change(api: Api, db: () => Database) {
  api.route({
    method: 'put',
    path: PATH,
    access: 'enrolments.manage',
    params: CourseParams,
    body: CatalogEdit,
    response: CatalogSettings,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const saved = await saveCatalogSetting(db(), actorOf(principal, requestId), {
        courseId: params.courseId,
        ...body,
      });
      if (!saved) {
        throw noSuchCourse();
      }
      if (saved === 'changed_meanwhile') {
        throw changedMeanwhile('this catalog setting', ['enabled']);
      }
      return saved;
    },
  });
}

function offers(api: Api, db: () => Database) {
  api.route({
    method: 'get',
    path: '/me/catalog',
    access: 'signed-in',
    query: PageQuery,
    response: CourseCatalog,
    handler: async ({ principal: { organisationId, id }, query: { cursor, limit } }) => {
      const after = decodeCursor(CourseListKey, cursor);
      const page = await myCatalog(db(), { organisationId, id }, { after, limit });
      return { items: page.items, nextCursor: encodeCursor(page.next) };
    },
  });
}

function join(api: Api, db: () => Database) {
  api.route({
    method: 'put',
    path: '/me/catalog/:courseId',
    access: 'signed-in',
    params: CourseParams,
    response: CatalogJoined,
    errors: ['not_found'],
    handler: async ({ principal, params, requestId }) => {
      const status = await joinListedCourse(
        db(),
        { organisationId: principal.organisationId, id: principal.id, requestId },
        params.courseId,
      );
      if (status === 'unavailable') {
        throw noSuchCourse();
      }
      return { status };
    },
  });
}

function takeBack(api: Api, db: () => Database) {
  api.route({
    method: 'delete',
    path: '/me/catalog/:courseId',
    access: 'signed-in',
    params: CourseParams,
    response: CatalogTakenBack,
    errors: ['not_found'],
    handler: async ({ principal, params, requestId }) => {
      const learner = { organisationId: principal.organisationId, id: principal.id, requestId };
      const left = await takeBackRequest(db(), learner, params.courseId);
      if (!left || (!left.isIn && !left.way)) {
        throw noSuchCourse();
      }
      const { isIn, way } = left;
      if (isIn) {
        return { status: 'already_enrolled' as const };
      }
      const status = 'taken_back' as const;
      return way && way !== 'join' ? { status, join: way } : { status };
    },
  });
}

export function registerCatalogRoutes(api: Api, db: () => Database) {
  policies(api, db);
  change(api, db);
  offers(api, db);
  join(api, db);
  takeBack(api, db);
}
