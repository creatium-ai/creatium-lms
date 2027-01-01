import {
  CourseModules,
  CourseParams,
  type SavedModule,
  SaveModulesBody,
} from '@open-lms/contracts';
import {
  type Database,
  findCourseModules,
  type ItemFiles,
  lessonFilesIn,
  type ReadModules,
  saveCourseModules,
  type SaveModulesResult,
  type SeesPeople,
  type ShownItem,
} from '@open-lms/db';
import { type ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { logFinished } from '../learning/log-events.js';
import { type LtiContext } from '../lti/context.js';
import { mayOpenAt, toolsAreOff } from '../lti/opens-at.js';
import { actorOf } from '../people/answer.js';
import { noFile, notOffered } from './course-modules-refusals.js';
import { noSuchCourse, notOpenable, toContent } from './course-shapes.js';
import { shownMarks } from './lesson-opening.js';
import { fileGone, pageChangedSince } from './file-values.js';
import { REFUSALS } from './module-refusals.js';
import { madeWith } from './link-shown.js';
import { packageTeller } from './package-seen.js';
import { peopleTeller, seesPeople } from './people-rules.js';
import { toSentModule } from './sent-modules.js';
import { openedOverHttp, openedWhileOff, toolGone } from './tool-lesson-refusals.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/modules';

function toItem(
  { id, title, description, started, answered, textAbove, ...columns }: ShownItem,
  files: ItemFiles,
) {
  const video = files.videos.get(columns.videoId ?? '');
  const content = toContent(columns, video, lessonFilesIn(files.lessonFiles, columns));
  if (content === null) {
    throw new Error(`item ${id} has nothing to open`);
  }
  const about = { id, title, description, ...(textAbove && { textAbove }) };
  const marks = { ...shownMarks(columns), ...(answered && { answered }) };
  return { ...about, content, started, ...marks };
}

export async function toCourseModules(
  db: Database,
  organisationId: string,
  { modules, files, ...course }: ReadModules,
  /** What its reader may see of the people of the company. Left out: nothing. */
  sees?: SeesPeople,
): Promise<CourseModules> {
  const items = modules.flatMap((module) => module.items);
  const packageOf = await packageTeller(db, organisationId, course.courseId, items);
  const whom = await peopleTeller(db, organisationId, modules, sees);
  return {
    ...course,
    modules: modules.map(
      ({ hidden, opensAt, opensAfterDays, opensWhen, opensFor, textBelow, ...module }) => ({
        ...module,
        ...shownMarks({ hidden, opensAt, opensAfterDays, opensWhen }),
        ...whom(opensFor),
        ...(textBelow && { textBelow }),
        items: module.items.map((row) => {
          const [item, played] = [toItem(row, files), packageOf(row)];
          const content = madeWith(item.content, played?.format);
          return { ...item, content, ...whom(row.opensFor), package: played };
        }),
      }),
    ),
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
      return toCourseModules(db(), principal.organisationId, found, seesPeople(principal));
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
        sees: seesPeople(principal),
      });
      if (result.status !== 'saved') {
        throw refusalOf(result, body.modules, lti);
      }
      if (result.counts) {
        const { courseId, revision } = result.course;
        log({ level: 'info', msg: 'course modules changed', courseId, revision, ...result.counts });
        logFinished(log, principal.organisationId, courseId, result.finished);
      }
      return toCourseModules(db(), principal.organisationId, result.course, seesPeople(principal));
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
