import { CourseModules, CourseParams, SaveModulesBody } from '@open-lms/contracts';
import {
  type Database,
  findCourseModules,
  type ReadModules,
  saveCourseModules,
  type ShownItem,
  videoFiles,
  type VideoRow,
} from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { mayOpenAt } from '../lti/opens-at.js';
import { actorOf } from '../people/answer.js';
import { savedModules, toSentModule } from './course-modules-save.js';
import { noSuchCourse, toContent } from './course-shapes.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/modules';

type Files = ReadonlyMap<string, VideoRow>;

function toItem({ id, title, description, started, ...columns }: ShownItem, files: Files) {
  const content = toContent(columns, files.get(columns.videoId ?? ''));
  if (content === null) {
    throw new Error(`item ${id} has nothing to open`);
  }
  return { id, title, description, content, started };
}

export async function toCourseModules(
  db: Database,
  organisationId: string,
  { modules, ...course }: ReadModules,
): Promise<CourseModules> {
  const items = modules.flatMap((module) => module.items);
  const ids = items.flatMap(({ videoId }) => videoId ?? []);
  const files = await videoFiles(db, organisationId, ids);
  return {
    ...course,
    modules: modules.map((module) => ({
      ...module,
      items: module.items.map((item) => toItem(item, files)),
    })),
  };
}

function registerRead(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    response: CourseModules,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const found = await findCourseModules(db(), principal.organisationId, params.courseId);
      if (!found) {
        throw noSuchCourse();
      }
      return toCourseModules(db(), principal.organisationId, found);
    },
  });
}

function registerSave(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    body: SaveModulesBody,
    response: CourseModules,
    errors: [
      'not_found',
      'conflict',
      'modules_changed',
      'item_not_openable',
      'library_item_unavailable',
      'lti_unavailable',
    ],
    handler: async ({ principal, params, body, log, requestId }) => {
      const result = await saveCourseModules(db(), actorOf(principal, requestId), {
        courseId: params.courseId,
        revision: body.revision,
        modules: body.modules.map(toSentModule),
        mayOpenAt: mayOpenAt(lti),
      });
      const course = savedModules(result, body.modules, { principal, log, lti });
      return toCourseModules(db(), principal.organisationId, course);
    },
  });
}

/** The modules of a course with the items in them, read and saved as one list. */
export function registerCourseModuleRoutes(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
): void {
  registerRead(api, db);
  registerSave(api, db, lti);
}
