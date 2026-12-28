import {
  CourseModules,
  CourseParams,
  type ItemContentInput,
  type SavedItem,
  type SavedModule,
  SaveModulesBody,
} from '@open-lms/contracts';
import {
  type Database,
  findCourseModules,
  type ItemContentValues,
  type NotOffered,
  type ReadModules,
  saveCourseModules,
  type SaveModulesResult,
  type SaveRefusal,
  type SentCopy,
  type SentItem,
  type SentModule,
  type ShownItem,
  videoFiles,
  type VideoRow,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { logFinished } from '../learning/log-events.js';
import { type LtiContext } from '../lti/context.js';
import { mayOpenAt, toolsAreOff } from '../lti/opens-at.js';
import { actorOf } from '../people/answer.js';
import { noSuchCourse, notOpenable, toContent, toContentValues } from './course-shapes.js';
import { toPageValues } from './page-values.js';
import { linkShown } from './link-shown.js';
import { packageTeller } from './package-seen.js';
import { openedOverHttp, openedWhileOff, toolGone } from './tool-lesson-refusals.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/modules';

const conflict = (message: string) => () => new ApiError('conflict', message);

const publishedMeanwhile = () =>
  new ApiError('conflict', 'This course was published meanwhile, so nothing was saved', [
    { path: 'wasPublished', message: 'Learners get what is saved now. Send true to save it' },
  ]);

const REFUSALS: Record<SaveRefusal, () => ApiError> = {
  not_found: noSuchCourse,
  published_meanwhile: publishedMeanwhile,
  modules_changed: () =>
    new ApiError('modules_changed', 'Someone else changed this course, so nothing was saved'),
  started: conflict('People have started this course, so it cannot be divided into modules'),
  not_an_item: conflict('What this course plays cannot be part of a course with modules yet'),
  unknown: () => new ApiError('not_found', 'A module or an item is not in this course'),
  kind_in_use: conflict('People have started this item, so its kind cannot change'),
  no_such_page: () => new ApiError('not_found', 'There is no such page'),
  no_package: conflict('This item has no package, so upload one first'),
  not_launchable: conflict('A published course needs an item, and every video needs its length'),
};

const notOffered = ({ module, item }: NotOffered): ApiError =>
  new ApiError(
    'library_item_unavailable',
    'An item is no longer offered in the library, so nothing was saved',
    [
      {
        path: `modules.${module}.items.${item}.libraryItemId`,
        message: 'Take this item out, or choose another one',
      },
    ],
  );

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
  const packageOf = await packageTeller(db, organisationId, course.courseId, items);
  return {
    ...course,
    modules: modules.map((module) => ({
      ...module,
      items: module.items.map((item) => ({ ...toItem(item, files), package: packageOf(item) })),
    })),
  };
}

// The database writes ids in lower case, and here they are compared as text.
const known = (id: string | undefined) => (id === undefined ? {} : { id: id.toLowerCase() });

function toItemContent(content: ItemContentInput): ItemContentValues {
  if (content.kind === 'page' || content.kind === 'scorm') {
    return toPageValues(content);
  }
  const { kind, url } = content;
  // A tool without an address takes that of the tool.
  return { ...toContentValues(content), ...linkShown(content), kind, contentUrl: url ?? '' };
}

const toSentItem = ({ id, title = '', description, content }: SavedItem): SentItem => ({
  ...known(id),
  title,
  description: description || null,
  ...(content ? { content: toItemContent(content) } : {}),
});

const toSentCopy = (libraryItemId: string, { title, description }: SavedItem): SentCopy => ({
  libraryItemId: libraryItemId.toLowerCase(),
  ...(title === undefined ? {} : { title }),
  ...(description === undefined ? {} : { description: description || null }),
});

const toSentModule = ({ id, title, items }: SavedModule): SentModule => ({
  ...known(id),
  title,
  items: items.map((item) =>
    item.libraryItemId ? toSentCopy(item.libraryItemId, item) : toSentItem(item),
  ),
});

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

function refusalOf(
  result: Exclude<SaveModulesResult, { status: 'saved' }>,
  sent: readonly SavedModule[],
  lti: () => LtiContext,
): ApiError {
  switch (result.status) {
    case 'not_openable':
      return notOpenable(result.item);
    case 'not_offered':
      return notOffered(result.at);
    case 'no_such_tool':
      return toolGone(result.at);
    case 'tool_not_openable':
      return (toolsAreOff(lti) ? openedWhileOff : openedOverHttp)(sent, result.at);
    default:
      return REFUSALS[result.status]();
  }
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
        wasPublished: body.wasPublished,
        modules: body.modules.map(toSentModule),
        mayOpenAt: mayOpenAt(lti),
      });
      if (result.status !== 'saved') {
        throw refusalOf(result, body.modules, lti);
      }
      if (result.counts) {
        const { courseId, revision } = result.course;
        log({ level: 'info', msg: 'course modules changed', courseId, revision, ...result.counts });
        logFinished(log, principal.organisationId, courseId, result.finished);
      }
      return toCourseModules(db(), principal.organisationId, result.course);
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
