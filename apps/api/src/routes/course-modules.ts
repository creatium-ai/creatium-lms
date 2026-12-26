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
  type LessonFileRow,
  lessonFilesById,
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
import { actorOf } from '../people/answer.js';
import { noSuchCourse, notOpenable, toContent, toContentValues } from './course-shapes.js';
import { noSuchLessonFile, toFileValues } from './file-values.js';
import { toPageValues } from './page-values.js';
import { linkShown } from './link-shown.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/modules';

const conflict = (message: string) => () => new ApiError('conflict', message);

const REFUSALS: Record<SaveRefusal, () => ApiError> = {
  not_found: noSuchCourse,
  modules_changed: () =>
    new ApiError('modules_changed', 'Someone else changed this course, so nothing was saved'),
  started: conflict('People have started this course, so it cannot be divided into modules'),
  not_an_item: conflict('What this course plays cannot be part of a course with modules yet'),
  unknown: () => new ApiError('not_found', 'A module or an item is not in this course'),
  kind_in_use: conflict('People have started this item, so its kind cannot change'),
  no_such_page: () => new ApiError('not_found', 'There is no such page'),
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

/** Says which of the items sent names the file that is not there. */
function fileGone(modules: readonly SavedModule[], fileId: string): ApiError {
  const isIt = ({ content }: SavedItem) =>
    content?.kind === 'file' && content.fileId.toLowerCase() === fileId;
  const module = modules.findIndex(({ items }) => items.some(isIt));
  const item = modules[module]?.items.findIndex(isIt) ?? 0;
  return noSuchLessonFile(`modules.${module}.items.${item}.content.fileId`);
}

interface Files {
  videos: ReadonlyMap<string, VideoRow>;
  lessonFiles: ReadonlyMap<string, LessonFileRow>;
}

function toItem({ id, title, description, started, ...columns }: ShownItem, files: Files) {
  const video = files.videos.get(columns.videoId ?? '');
  const content = toContent(columns, video, files.lessonFiles.get(columns.fileId ?? ''));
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
  const fileIds = items.flatMap(({ fileId }) => fileId ?? []);
  const files = {
    videos: await videoFiles(db, organisationId, ids),
    lessonFiles: await lessonFilesById(db, organisationId, fileIds),
  };
  return {
    ...course,
    modules: modules.map((module) => ({
      ...module,
      items: module.items.map((item) => toItem(item, files)),
    })),
  };
}

// The database writes ids in lower case, and here they are compared as text.
const known = (id: string | undefined) => (id === undefined ? {} : { id: id.toLowerCase() });

function toItemContent(content: ItemContentInput): ItemContentValues {
  if (content.kind === 'page') {
    return toPageValues(content);
  }
  if (content.kind === 'file') {
    return toFileValues(content);
  }
  const { kind, url: contentUrl } = content;
  return {
    ...toContentValues(content),
    ...linkShown(content),
    kind,
    contentUrl: contentUrl ?? null,
  };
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

type Refused = Exclude<SaveModulesResult, { status: 'saved' }>;

function refusalOf(result: Refused, sent: readonly SavedModule[]): ApiError {
  switch (result.status) {
    case 'not_openable':
      return notOpenable(result.item);
    case 'not_offered':
      return notOffered(result.at);
    case 'no_such_file':
      return fileGone(sent, result.fileId);
    default:
      return REFUSALS[result.status]();
  }
}

function registerSave(api: Api, db: () => Database): void {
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
    ],
    handler: async ({ principal, params, body, log, requestId }) => {
      const result = await saveCourseModules(db(), actorOf(principal, requestId), {
        courseId: params.courseId,
        revision: body.revision,
        modules: body.modules.map(toSentModule),
      });
      if (result.status !== 'saved') {
        throw refusalOf(result, body.modules);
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
export function registerCourseModuleRoutes(api: Api, db: () => Database): void {
  registerRead(api, db);
  registerSave(api, db);
}
