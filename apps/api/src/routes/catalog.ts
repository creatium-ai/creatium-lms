import {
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
import type { Api } from '../http/route.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { actorOf } from '../people/answer.js';
import { noSuchCourse } from './course-shapes.js';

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

function learners(api: Api, db: () => Database) {
  api.route({
    method: 'get',
    path: '/me/catalog',
    access: 'signed-in',
    response: CourseCatalog,
    handler: ({ principal, requestId }) =>
      myCatalog(db(), { organisationId: principal.organisationId, id: principal.id, requestId }),
  });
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
      return {
        status: isIn ? 'already_enrolled' : 'taken_back',
        ...(!isIn && way && way !== 'join' ? { join: way } : {}),
      };
    },
  });
}

export function registerCatalogRoutes(api: Api, db: () => Database) {
  policies(api, db);
  change(api, db);
  learners(api, db);
}
