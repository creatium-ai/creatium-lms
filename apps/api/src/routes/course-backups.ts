import {
  COURSE_FILE_TYPE,
  CourseBackupList,
  CourseBackupParams,
  CourseBackupSettings,
  CourseBackupSettingsBody,
  CourseBackupsQuery,
  ImportCourseQuery,
  ImportedCourse,
} from '@open-lms/contracts';
import {
  courseBackupStatus,
  deleteCourseBackup,
  type Database,
  listCourseBackups,
  saveCourseBackups,
} from '@open-lms/db';
import { z } from 'zod';
import { type FileAsked, noSuchFile, sendBackup, withBackup } from '../course-backups/take.js';
import { type TakenHere } from '../course-file/check-videos.js';
import { importCourse } from '../course-file/import.js';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type LtiSettings } from '../lti/settings.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { type MediaStore } from '../storage/media-store.js';
import { type ObjectStore } from '../storage/object-store.js';
import { describeCourse } from './course-answers.js';
import { EnrolmentListKey, iso } from './course-shapes.js';

/** Who chooses them sees them. The content of a course is for who manages courses. */
const CHOOSE = 'platform.manage';
const TAKE = 'courses.manage';
const policy = peoplePolicy(CHOOSE);
const FILES = '/course-backups';
const SETTINGS = `${FILES}/settings`;

interface Options extends TakenHere {
  packages?: ObjectStore;
  videos?: MediaStore;
  settings?: LtiSettings;
}

function registerSettings(api: Api, db: () => Database, available: boolean): void {
  const describe = async (organisationId: string): Promise<CourseBackupSettings> => {
    const { settings, ...rest } = await courseBackupStatus(db(), organisationId);
    return {
      every: settings?.every ?? null,
      keep: settings?.keep ?? null,
      nextAt: settings ? iso(settings.nextAt) : null,
      available,
      ...rest,
    };
  };
  api.route({
    method: 'get',
    path: SETTINGS,
    access: CHOOSE,
    response: CourseBackupSettings,
    handler: ({ principal }) => describe(principal.organisationId),
  });
  api.route({
    method: 'put',
    path: SETTINGS,
    access: CHOOSE,
    body: CourseBackupSettingsBody,
    response: CourseBackupSettings,
    errors: ['content_unavailable'],
    handler: async ({ principal, requestId, body }) => {
      // Turning them off always works.
      if (body.every !== null && !available) {
        throw new ApiError('content_unavailable', 'This server has nowhere to keep files');
      }
      const result = await saveCourseBackups(db(), actorOf(principal, requestId), policy, body);
      if (result !== 'saved') {
        throw refusalOf(result);
      }
      return describe(principal.organisationId);
    },
  });
}

function registerFiles(api: Api, db: () => Database, media?: MediaStore): void {
  api.route({
    method: 'get',
    path: FILES,
    access: CHOOSE,
    query: CourseBackupsQuery,
    response: CourseBackupList,
    handler: async ({ principal: { organisationId }, query: { cursor, ...asked } }) => {
      const after = decodeCursor(EnrolmentListKey, cursor);
      const page = await listCourseBackups(db(), { ...asked, organisationId, after });
      const items = page.items.map((row) => ({ ...row, createdAt: iso(row.createdAt) }));
      return { items, nextCursor: encodeCursor(page.next) };
    },
  });
  api.route({
    method: 'get',
    path: `${FILES}/:id/file`,
    access: TAKE,
    params: CourseBackupParams,
    noHead: true,
    response: z.custom<{ asked: FileAsked; userId: string }>(),
    statuses: [200],
    sends: [COURSE_FILE_TYPE],
    errors: ['not_found', 'too_many_requests', 'content_unavailable', 'storage_unavailable'],
    handler: ({ principal, requestId, params: { id } }) => ({
      asked: { db: db(), media, actor: actorOf(principal, requestId), id },
      userId: principal.id,
    }),
    send: ({ asked, userId }, _req, res) => sendBackup(asked, userId, res),
  });
}

/** For who chooses how many there are. Nothing but the one file goes. */
function registerDeleting(api: Api, db: () => Database): void {
  api.route({
    method: 'delete',
    path: `${FILES}/:id`,
    access: CHOOSE,
    params: CourseBackupParams,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params: { id } }) => {
      const actor = actorOf(principal, requestId);
      const result = await deleteCourseBackup(db(), actor, policy, id);
      if (result === 'not_found') {
        throw noSuchFile();
      }
      if (result !== 'deleted') {
        throw refusalOf(result);
      }
      return null;
    },
  });
}

/** Makes a new draft of such a file. The course it was made of stays as it is. */
function registerRestore(api: Api, db: () => Database, options: Options): void {
  const { maxVideoBytes, maxLessonFileBytes, playsH5p, settings, packages, videos } = options;
  const here = { maxVideoBytes, maxLessonFileBytes, playsH5p };
  api.route({
    method: 'post',
    path: `${FILES}/:id/restore`,
    access: TAKE,
    params: CourseBackupParams,
    query: ImportCourseQuery,
    response: ImportedCourse,
    status: 201,
    errors: [
      'not_found',
      'package_refused',
      'payload_too_large',
      'too_many_requests',
      'company_storage_limit',
      'company_categories_limit',
      'conflict',
      'content_unavailable',
      'storage_unavailable',
    ],
    handler: async ({ principal, requestId, params: { id }, query: { key }, log }) => {
      const actor = actorOf(principal, requestId);
      const context = { db: db(), stores: { packages, videos }, actor, log, here, settings };
      const asked = { db: db(), media: videos, actor, id };
      const { course, isNew, ...leftOut } = await withBackup(asked, (raw) =>
        importCourse(context, raw, key),
      );
      if (isNew) {
        log({ level: 'info', msg: 'course made from an automatic file', courseId: course.id });
      }
      return { course: await describeCourse(db(), course), ...leftOut };
    },
  });
}

/** The course files that the LMS makes by itself, for a company that turned them on. */
export function registerCourseBackupRoutes(api: Api, db: () => Database, options: Options): void {
  registerSettings(api, db, options.videos !== undefined);
  registerFiles(api, db, options.videos);
  registerDeleting(api, db);
  registerRestore(api, db, options);
}
