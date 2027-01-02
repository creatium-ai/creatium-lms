import {
  CatalogQuery,
  CatalogSettings,
  CatalogEdit,
  CourseParams,
  CourseCatalog,
  CatalogJoined,
  CatalogTakenBack,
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
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { actorOf } from '../people/answer.js';
import { registerJoinByCode } from './catalog-code.js';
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
      if (saved === 'past') {
        const details = [{ path: 'body.code.until', message: 'This day is over' }];
        throw new ApiError('validation_failed', 'The last day of the code is over', details);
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
    query: CatalogQuery,
    response: CourseCatalog,
    handler: async ({ principal: { organisationId, id }, query }) => {
      const { cursor, limit, codes, courseId } = query;
      const after = decodeCursor(CourseListKey, cursor);
      const asked = { after, limit, codes: codes !== undefined, courseId };
      const { next, ...page } = await myCatalog(db(), { organisationId, id }, asked);
      return { ...page, nextCursor: encodeCursor(next) };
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
      const { isIn, way, needsCode } = left;
      if (isIn) {
        return { status: 'already_enrolled' as const };
      }
      const status = 'taken_back' as const;
      if (needsCode) {
        return { status, needsCode };
      }
      return way && way !== 'join' ? { status, join: way } : { status };
    },
  });
}

export function registerCatalogRoutes(api: Api, db: () => Database) {
  policies(api, db);
  change(api, db);
  registerJoinByCode(api, db);
  offers(api, db);
  join(api, db);
  takeBack(api, db);
}
