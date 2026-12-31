import {
  BrandPicture,
  Course,
  CourseParams,
  CoursePictureBody,
  CoursePictureQuery,
} from '@open-lms/contracts';
import {
  findCoursePicture,
  findMyCourse,
  isOffered,
  removeCoursePicture,
  saveCoursePicture,
  type CoursePictureRow,
  type CourseRow,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { anyOf, overUnits, type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { describeCourse } from './course-answers.js';
import { changedMeanwhile } from './course-content.js';
import { publishedMeanwhile } from './course-refused.js';
import { noSuchCourse } from './course-shapes.js';
import { pictureOf } from './picture.js';

const CHANGE = 'courses.manage';
const PATH = '/courses/:courseId/picture';

function answered(row: CoursePictureRow | undefined): BrandPicture {
  if (!row) {
    throw new ApiError('not_found', 'This course has no picture of its own');
  }
  const { version, contentType, bytes } = row;
  return { version, contentType, data: bytes.toString('base64') };
}

function found(course: CourseRow | undefined): CourseRow {
  if (!course) {
    throw noSuchCourse();
  }
  return course;
}

function saved(result: Awaited<ReturnType<typeof saveCoursePicture>>): CourseRow {
  if (result && 'status' in result) {
    throw result.status === 'published_meanwhile'
      ? publishedMeanwhile()
      : changedMeanwhile(result.fields);
  }
  return found(result);
}

function registerReads(api: Api, db: () => Database): void {
  /**
   * The picture uploaded for a course, for whoever its lists show the course to: authors all of
   * them, a progress reader those that people in their scope learn.
   */
  api.route({
    method: 'get',
    path: PATH,
    access: anyOf(CHANGE, overUnits('progress.read')),
    params: CourseParams,
    response: BrandPicture,
    errors: ['not_found'],
    handler: async ({ principal, scopes, params: { courseId } }) => {
      const { organisationId, permissions } = principal;
      const scope = permissions.includes(CHANGE) ? undefined : scopes['progress.read'];
      return answered(await findCoursePicture(db(), organisationId, courseId, scope));
    },
  });

  /** The same for a learner: only of a course they see among their own, or that is offered to them. */
  api.route({
    method: 'get',
    path: '/me/courses/:courseId/picture',
    access: 'signed-in',
    params: CourseParams,
    response: BrandPicture,
    errors: ['not_found'],
    handler: async ({ principal, params: { courseId } }) => {
      const { organisationId, id: userId } = principal;
      const mine = await findMyCourse(db(), { organisationId, userId, courseId });
      // One answer for every reason, so it tells nobody which courses there are.
      const isShown =
        mine.status === 'found' ||
        (await isOffered(db(), { organisationId, id: userId }, courseId));
      return answered(
        isShown ? await findCoursePicture(db(), organisationId, courseId) : undefined,
      );
    },
  });
}

function registerUpload(api: Api, db: () => Database): void {
  /** Sets or replaces it. It takes the place of a chosen photo or an address. */
  api.route({
    method: 'put',
    path: PATH,
    access: CHANGE,
    params: CourseParams,
    query: CoursePictureQuery,
    body: CoursePictureBody,
    response: Course,
    errors: ['not_found', 'company_storage_limit'],
    handler: async ({ principal, requestId, params: { courseId }, query, body, log }) => {
      const picture = pictureOf(body);
      const actor = actorOf(principal, requestId);
      const seen = { coverVersion: body.coverVersion ?? null, wasPublished: query.wasPublished };
      const course = saved(await saveCoursePicture(db(), actor, courseId, picture, seen));
      log({
        level: 'info',
        msg: 'course picture saved',
        courseId,
        byteSize: picture.bytes.length,
      });
      return describeCourse(db(), course);
    },
  });
}

export function registerCoursePictureRoutes(api: Api, db: () => Database): void {
  registerReads(api, db);
  registerUpload(api, db);

  /** Goes back to the default picture. */
  api.route({
    method: 'delete',
    path: PATH,
    access: CHANGE,
    params: CourseParams,
    response: Course,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params: { courseId }, log }) => {
      const actor = actorOf(principal, requestId);
      const course = found(await removeCoursePicture(db(), actor, courseId));
      log({ level: 'info', msg: 'course picture removed', courseId });
      return describeCourse(db(), course);
    },
  });
}
