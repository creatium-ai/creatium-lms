import {
  CourseParams,
  CoursePictureSettings,
  CoursePictureSettingsBody,
  MadePicture,
  MadePictureQuery,
} from '@open-lms/contracts';
import {
  findCourse,
  madeForNewCourses,
  setMadeForNewCourses,
  type CourseRow,
  type Database,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { canMakePictures, pictureState, startPicture } from '../modules/course-picture/make.js';
import { type PictureMaker } from '../modules/course-picture/settings.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { noSuchCourse } from './course-shapes.js';

const CHANGE = 'courses.manage';
const PATH = '/courses/:courseId/picture/make';
const SETTINGS = '/admin/course-picture-settings';
const ADMIN = 'platform.manage';
const policy = peoplePolicy(ADMIN);
type GetDb = () => Database;

async function checkCourse(db: Database, organisationId: string, courseId: string): Promise<void> {
  if (!(await findCourse(db, organisationId, courseId))) {
    throw noSuchCourse();
  }
}

function registerPictureStatus(api: Api, db: GetDb, maker: PictureMaker): void {
  /** Whether a picture can be made for this course, and how the last one went. */
  api.route({
    method: 'get',
    path: PATH,
    access: CHANGE,
    params: CourseParams,
    response: MadePicture,
    query: MadePictureQuery,
    handler: async ({ principal, requestId, params: { courseId }, query }) => {
      await checkCourse(db(), principal.organisationId, courseId);
      return pictureState(
        { db: db(), maker },
        actorOf(principal, requestId),
        courseId,
        query.orderId,
      );
    },
  });
}

function registerMaking(api: Api, db: GetDb, maker: PictureMaker): void {
  /**
   * Makes a picture for the course with the company's own OpenAI key, which pays for it. It answers
   * at once. Poll with the returned order id to preview the result before saving it.
   */
  api.route({
    method: 'post',
    path: PATH,
    access: CHANGE,
    params: CourseParams,
    response: MadePicture,
    handler: async ({ principal, requestId, params: { courseId }, log }): Promise<MadePicture> => {
      await checkCourse(db(), principal.organisationId, courseId);
      const deps = { db: db(), maker, log };
      const actor = actorOf(principal, requestId);
      const result = await startPicture(deps, actor, { courseId, automatic: false });
      if (result === 'not_found') {
        throw noSuchCourse();
      }
      if (result === 'not_set_up' || result === 'day_limit') {
        return {
          available: result === 'day_limit',
          state: 'failed',
          problem: result,
        };
      }
      return {
        available: true,
        state: 'making',
        problem: null,
        ...(typeof result === 'object' ? result : {}),
      };
    },
  });
}

/** Whether new courses get a made picture. */
function registerSettings(api: Api, db: GetDb, maker: PictureMaker): void {
  const settingsOf = async (organisationId: string): Promise<CoursePictureSettings> => ({
    forNewCourses: await madeForNewCourses(db(), organisationId),
    available: await canMakePictures({ db: db(), maker }, organisationId),
    perDay: maker.perDay,
  });
  api.route({
    method: 'get',
    path: SETTINGS,
    access: ADMIN,
    response: CoursePictureSettings,
    handler: ({ principal }) => settingsOf(principal.organisationId),
  });
  api.route({
    method: 'put',
    path: SETTINGS,
    access: ADMIN,
    body: CoursePictureSettingsBody,
    response: CoursePictureSettings,
    handler: async ({ principal, requestId, body: { forNewCourses } }) => {
      const actor = actorOf(principal, requestId);
      if ((await setMadeForNewCourses(db(), actor, policy, forNewCourses)) === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      return settingsOf(principal.organisationId);
    },
  });
}

export function registerMadePictureRoutes(api: Api, db: GetDb, maker: PictureMaker): void {
  registerPictureStatus(api, db, maker);
  registerMaking(api, db, maker);
  registerSettings(api, db, maker);
}

/** Told of each course that is made. `isDefault`: nobody chose the picture it has. */
export type OnNewCourse = (
  course: CourseRow,
  by: { principal: Principal; requestId: string; log: Log; isDefault: boolean },
) => void;

/** Starts a picture for a new course, when its company wants that. Making the course never waits. */
export const pictureForNewCourse =
  (db: GetDb, maker: PictureMaker): OnNewCourse =>
  (course, { principal, requestId, log, isDefault }) => {
    if (!isDefault) {
      return;
    }
    const asked = { courseId: course.id, automatic: true };
    void startPicture({ db: db(), maker, log }, actorOf(principal, requestId), asked).catch(
      (err: unknown) =>
        log({ level: 'warn', msg: 'course picture not started', error: reasonOf(err) }),
    );
  };
