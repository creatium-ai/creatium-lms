import { Course, CourseParams, PublishCourseBody } from '@open-lms/contracts';
import { type CourseRow, type Database, type PublishResult, setPublished } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { logPublished } from '../learning/log-events.js';
import { actorOf } from '../people/answer.js';
import { describeCourse } from './course-answers.js';
import { refusedChange } from './course-refused.js';
import { nothingShown } from './module-refusals.js';
import { notOpenable, toolRemoved } from './course-shapes.js';

const ACCESS = 'courses.manage';
const ONE = '/courses/:courseId';

function turned(result: PublishResult): CourseRow {
  switch (result.status) {
    case 'updated':
      return result.course;
    case 'not_openable':
      throw notOpenable(result.item);
    case 'tool_removed':
      throw toolRemoved(result.item);
    case 'modules_changed':
      throw new ApiError('modules_changed', 'The lessons changed since, so nothing was published');
    case 'shown_lesson':
      throw nothingShown();
    default:
      throw refusedChange(result.status);
  }
}

function registerPublish(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: `${ONE}/publish`,
    access: ACCESS,
    params: CourseParams,
    body: PublishCourseBody,
    response: Course,
    errors: ['conflict', 'item_not_openable', 'modules_changed'],
    handler: async ({ principal, params, body, requestId, log }) => {
      const actor = actorOf(principal, requestId);
      const result = await setPublished(db(), actor, params.courseId, true, body.revision);
      logPublished(log, result);
      return describeCourse(db(), turned(result));
    },
  });
}

function registerUnpublish(api: Api, db: () => Database): void {
  /** Unpublishing takes the course away from learners; what they did stays recorded. */
  api.route({
    method: 'post',
    path: `${ONE}/unpublish`,
    access: ACCESS,
    params: CourseParams,
    response: Course,
    handler: async ({ principal, params, requestId }) => {
      const actor = actorOf(principal, requestId);
      return describeCourse(db(), turned(await setPublished(db(), actor, params.courseId, false)));
    },
  });
}

/** Makes a course live for learners, as it was looked at, and takes it away again. */
export function registerCoursePublishing(api: Api, db: () => Database): void {
  registerPublish(api, db);
  registerUnpublish(api, db);
}
