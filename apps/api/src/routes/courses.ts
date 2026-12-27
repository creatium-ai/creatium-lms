import {
  Course,
  CourseParams,
  CreateCourseBody,
  DeletedCourse,
  UpdateCourseBody,
} from '@open-lms/contracts';
import {
  createCourse,
  createCourseOnce,
  deleteCourse,
  findCourse,
  setPublished,
  updateCourse,
  type AuditActor,
  type CourseChangeResult,
  type CourseRow,
  type CourseUpdateResult,
  type Database,
  type NewCourse,
  type PublishResult,
} from '@open-lms/db';
import { actorOf } from '../people/answer.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { logPublished } from '../learning/log-events.js';
import { type LtiContext } from '../lti/context.js';
import { describeCourse } from './course-answers.js';
import {
  changedMeanwhile,
  changesOf,
  logChanged,
  logCreated,
  noSuchTool,
  seenOf,
  valuesOf,
} from './course-content.js';
import { registerCourseCopyRoute } from './course-copy.js';
import { registerCourseLists } from './course-lists.js';
import { registerCourseSpreadsheet } from './course-spreadsheet.js';
import { noSuchCourse, notOpenable, toolRemoved } from './course-shapes.js';
import { registerDeletedCourses } from './deleted-courses.js';

const ACCESS = 'courses.manage';
const ONE = '/courses/:courseId';

type Refusal = Exclude<CourseChangeResult['status'], 'updated' | 'not_found' | 'no_such_tool'>;
const REFUSED: Record<Refusal, string> = {
  kind_in_use: 'People have started this course, so its kind cannot change',
  not_launchable:
    'A published course needs content that can be opened, and a video needs its length',
  no_file: 'This course has no uploaded video to keep. Upload one or give an address.',
  has_modules: 'This course is made of modules, so its content is changed there',
};

export function refusedChange(status: Exclude<CourseChangeResult['status'], 'updated'>): ApiError {
  if (status === 'no_such_tool') {
    return noSuchTool();
  }
  return status === 'not_found' ? noSuchCourse() : new ApiError('conflict', REFUSED[status]);
}

function changed(result: PublishResult | CourseUpdateResult): CourseRow {
  if (result.status === 'updated') {
    return result.course;
  }
  if (result.status === 'not_openable') {
    throw notOpenable(result.item);
  }
  if (result.status === 'tool_removed') {
    throw toolRemoved(result.item);
  }
  if (result.status === 'changed_meanwhile') {
    throw changedMeanwhile(result.fields);
  }
  throw refusedChange(result.status);
}

/** The course of this request, new or, for a try sent again, the one that is there. */
async function made(
  db: Database,
  actor: AuditActor,
  key: string | undefined,
  sent: NewCourse,
): Promise<{ course: CourseRow; isNew: boolean }> {
  if (key === undefined) {
    const course = await createCourse(db, actor, sent);
    if (!course) {
      throw noSuchTool();
    }
    return { course, isNew: true };
  }
  const result = await createCourseOnce(db, actor, sent, key);
  if (result === 'deleted') {
    const message = 'The course that was made with this key has been deleted';
    throw new ApiError('conflict', message, [{ path: 'body.key', message }]);
  }
  if (!result) {
    throw noSuchTool();
  }
  return result;
}

function registerCreate(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'post',
    path: '/courses',
    access: ACCESS,
    body: CreateCourseBody,
    response: Course,
    status: 201,
    errors: ['conflict', 'lti_unavailable'],
    handler: async ({ principal, requestId, body, log }) => {
      if (body.content?.kind === 'video' && body.content.url === undefined) {
        throw new ApiError('conflict', REFUSED.no_file);
      }
      const { course, isNew } = await made(db(), actorOf(principal, requestId), body.key, {
        title: body.title,
        description: body.description || null,
        objectives: body.objectives,
        category: body.category || null,
        content: body.content ? await valuesOf(db, principal, body.content, lti) : null,
        thumbnailUrl: body.thumbnailUrl,
        coverPhoto: body.coverPhoto,
        inOrder: body.inOrder,
      });
      if (isNew) {
        logCreated(log, course);
      }
      return describeCourse(db(), course);
    },
  });
}

function registerRead(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: ONE,
    access: ACCESS,
    params: CourseParams,
    response: Course,
    handler: async ({ principal, params }) => {
      const course = await findCourse(db(), principal.organisationId, params.courseId);
      if (!course) {
        throw noSuchCourse();
      }
      return describeCourse(db(), course);
    },
  });
}

function registerChange(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'patch',
    path: ONE,
    access: ACCESS,
    params: CourseParams,
    body: UpdateCourseBody,
    response: Course,
    errors: ['lti_unavailable'],
    handler: async ({ principal, requestId, params, body, log }) => {
      const { content, was } = body;
      const changes = {
        ...changesOf(body),
        ...(content === undefined ? {} : { content: await valuesOf(db, principal, content, lti) }),
      };
      const actor = actorOf(principal, requestId);
      const course = changed(
        await updateCourse(db(), actor, params.courseId, changes, was && seenOf(was)),
      );
      logChanged(log, course, body);
      return describeCourse(db(), course);
    },
  });
}

function registerPublishAndDelete(api: Api, db: () => Database): void {
  for (const [action, published] of [
    ['publish', true],
    ['unpublish', false],
  ] as const) {
    /** Unpublishing takes the course away from learners; what they did stays recorded. */
    api.route({
      method: 'post',
      path: `${ONE}/${action}`,
      access: ACCESS,
      params: CourseParams,
      response: Course,
      ...(published ? { errors: ['conflict', 'item_not_openable'] as const } : {}),
      handler: async ({ principal, params, requestId, log }) => {
        const actor = actorOf(principal, requestId);
        const result = await setPublished(db(), actor, params.courseId, published);
        logPublished(log, result);
        return describeCourse(db(), changed(result));
      },
    });
  }

  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: CourseParams,
    response: DeletedCourse,
    handler: async ({ principal, params, requestId }) => {
      const result = await deleteCourse(db(), actorOf(principal, requestId), params.courseId);
      if (result === 'not_found') {
        throw noSuchCourse();
      }
      if (result === 'has_enrolments') {
        throw new ApiError('conflict', 'People are enrolled in this course. Unpublish it instead.');
      }
      return { id: params.courseId };
    },
  });
}

export function registerCourseRoutes(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
  webOrigin: string | undefined,
): void {
  registerCreate(api, db, lti);
  registerCourseSpreadsheet(api, db);
  registerCourseLists(api, db, webOrigin);
  registerCourseCopyRoute(api, db);
  registerRead(api, db);
  registerChange(api, db, lti);
  registerPublishAndDelete(api, db);
  registerDeletedCourses(api, db);
}
