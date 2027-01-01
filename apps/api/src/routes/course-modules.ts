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
  type ItemFiles,
  type KeptFile,
  type ReadModules,
  saveCourseModules,
  type SaveModulesResult,
  type SentCopy,
  type SentItem,
  type SentModule,
  type ShownItem,
} from '@open-lms/db';
import { type ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { logFinished } from '../learning/log-events.js';
import { type LtiContext } from '../lti/context.js';
import { mayOpenAt, toolsAreOff } from '../lti/opens-at.js';
import { actorOf } from '../people/answer.js';
import { toCollectionValues } from './collection-values.js';
import { noFile, notOffered } from './course-modules-refusals.js';
import { noSuchCourse, notOpenable, toContent, toContentValues } from './course-shapes.js';
import { sentOpening, shownMarks } from './lesson-opening.js';
import { toQuestionSetValues } from './question-set-values.js';
import { fileGone, pageChangedSince, toFileValues } from './file-values.js';
import { REFUSALS } from './module-refusals.js';
import { SESSION_VALUES } from './session-shapes.js';
import { toPageValues } from './page-values.js';
import { linkShown } from './link-shown.js';
import { packageTeller } from './package-seen.js';
import { openedOverHttp, openedWhileOff, toolGone } from './tool-lesson-refusals.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/modules';

function toItem({ id, title, description, started, ...columns }: ShownItem, files: ItemFiles) {
  const video = files.videos.get(columns.videoId ?? '');
  const content = toContent(columns, video, files.lessonFiles.get(columns.fileId ?? ''));
  if (content === null) {
    throw new Error(`item ${id} has nothing to open`);
  }
  return { id, title, description, content, started, ...shownMarks(columns) };
}

export async function toCourseModules(
  db: Database,
  organisationId: string,
  { modules, files, ...course }: ReadModules,
): Promise<CourseModules> {
  const items = modules.flatMap((module) => module.items);
  const packageOf = await packageTeller(db, organisationId, course.courseId, items);
  return {
    ...course,
    modules: modules.map(({ hidden, opensAt, opensAfterDays, ...module }) => ({
      ...module,
      ...shownMarks({ hidden, opensAt, opensAfterDays }),
      items: module.items.map((item) => ({ ...toItem(item, files), package: packageOf(item) })),
    })),
  };
}

// The database writes ids in lower case, and here they are compared as text.
const known = (id: string | undefined) => (id === undefined ? {} : { id: id.toLowerCase() });

function toItemContent(content: ItemContentInput): ItemContentValues | KeptFile {
  if (content.kind === 'page' || content.kind === 'scorm') {
    return toPageValues(content);
  }
  if (content.kind === 'file') {
    return toFileValues(content);
  }
  if (content.kind === 'session') {
    return SESSION_VALUES;
  }
  if (content.kind === 'questions') {
    return toQuestionSetValues(content);
  }
  if (content.kind === 'collection') {
    return toCollectionValues(content);
  }
  const { kind, url } = content;
  // Only a video may leave its address out to keep something: the file it has.
  if (kind === 'video' && (url ?? null) === null) {
    return { kind, completionPercent: content.completionPercent };
  }
  // A tool without an address takes that of the tool.
  return { ...toContentValues(content), ...linkShown(content), kind, contentUrl: url ?? '' };
}

const toSentItem = ({ id, title = '', description, content, ...marks }: SavedItem): SentItem => ({
  ...known(id),
  optional: marks.optional,
  hidden: marks.hidden,
  ...sentOpening(marks.opens),
  title,
  description: description || null,
  ...(content ? { content: toItemContent(content) } : {}),
});

const toSentCopy = (
  libraryItemId: string,
  { title, description, optional, hidden, opens }: SavedItem,
): SentCopy => ({
  optional,
  hidden,
  ...sentOpening(opens),
  libraryItemId: libraryItemId.toLowerCase(),
  ...(title === undefined ? {} : { title }),
  ...(description === undefined ? {} : { description: description || null }),
});

const toSentModule = ({ id, title, hidden, opens, items }: SavedModule): SentModule => ({
  ...known(id),
  title,
  hidden,
  ...sentOpening(opens),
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

function refusalOf(result: Refused, sent: readonly SavedModule[], lti: () => LtiContext): ApiError {
  switch (result.status) {
    case 'not_openable':
      return notOpenable(result.item);
    case 'not_offered':
      return notOffered(result.at);
    case 'no_file':
      return noFile(result.at);
    case 'no_such_file':
      return fileGone(sent, result.fileId);
    case 'item_changed':
      return pageChangedSince(result.at);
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
      'item_changed',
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
