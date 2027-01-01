import {
  CheckedCourseFile,
  COURSE_FILE_TYPE,
  CourseParams,
  type ErrorCode,
  ImportCourseQuery,
  ImportedCourse,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { z } from 'zod';
import { type TakenHere } from '../course-file/check-videos.js';
import { type Stores } from '../course-file/entries.js';
import { type Asked, sendCourse } from '../course-file/export.js';
import { checkCourseFile, importCourse } from '../course-file/import.js';
import { type LtiSettings } from '../lti/settings.js';
import { type Api } from '../http/route.js';
import { type Log } from '../http/request-context.js';
import { actorOf } from '../people/answer.js';
import { describeCourse } from './course-answers.js';

const ACCESS = 'courses.manage';
const ERRORS: ErrorCode[] = [
  'payload_too_large',
  'too_many_requests',
  'content_unavailable',
  'storage_unavailable',
];

interface AskedBy extends Asked {
  userId: string;
  log: Log;
}

/** All that an author put in a course, as one file to keep or to take to another LMS. */
function registerCourseExport(
  api: Api,
  db: () => Database,
  { settings, ...stores }: CourseFileOptions,
): void {
  api.route({
    method: 'get',
    path: '/courses/:courseId/export',
    access: ACCESS,
    params: CourseParams,
    noHead: true,
    response: z.custom<AskedBy>(),
    statuses: [200],
    sends: [COURSE_FILE_TYPE],
    errors: ['not_found', ...ERRORS],
    handler: ({ principal, requestId, params: { courseId }, log }) => ({
      actor: actorOf(principal, requestId),
      courseId,
      userId: principal.id,
      log,
    }),
    send: ({ userId, log, ...asked }, _req, res) =>
      sendCourse({ db: db(), stores, toolKey: settings?.keyEncryptionKeys.current }, asked, {
        res,
        userId,
        log,
      }),
  });
}

/** Says what such a file would make, and why it would not. It makes and keeps nothing. */
function registerCourseFileCheck(
  api: Api,
  db: () => Database,
  { maxVideoBytes, maxLessonFileBytes, settings, ...stores }: CourseFileOptions,
): void {
  const here = { maxVideoBytes, maxLessonFileBytes };
  api.route({
    method: 'post',
    path: '/courses/import/check',
    access: ACCESS,
    query: ImportCourseQuery,
    rawBody: COURSE_FILE_TYPE,
    response: CheckedCourseFile,
    errors: ['package_refused', 'company_storage_limit', ...ERRORS],
    handler: ({ principal, requestId, query, raw, log }) => {
      const actor = actorOf(principal, requestId);
      const context = { db: db(), stores, actor, log, here, settings };
      return checkCourseFile(context, raw, query.key);
    },
  });
}

/** Makes a new draft from such a file. It never changes a course that is there. */
function registerCourseImport(
  api: Api,
  db: () => Database,
  { maxVideoBytes, maxLessonFileBytes, settings, ...stores }: CourseFileOptions,
): void {
  const here = { maxVideoBytes, maxLessonFileBytes };
  api.route({
    method: 'post',
    path: '/courses/import',
    access: ACCESS,
    query: ImportCourseQuery,
    rawBody: COURSE_FILE_TYPE,
    response: ImportedCourse,
    status: 201,
    errors: [
      'package_refused',
      'company_storage_limit',
      'company_categories_limit',
      'conflict',
      ...ERRORS,
    ],
    handler: async ({ principal, requestId, query, raw, log }) => {
      const actor = actorOf(principal, requestId);
      const context = { db: db(), stores, actor, log, here, settings };
      const { course, toolsLeftOut, isNew } = await importCourse(context, raw, query.key);
      if (isNew) {
        log({ level: 'info', msg: 'course made from a file', courseId: course.id });
      }
      return { course: await describeCourse(db(), course), toolsLeftOut };
    },
  });
}

type CourseFileOptions = Stores & TakenHere & { settings?: LtiSettings };

export function registerCourseFileRoutes(
  api: Api,
  db: () => Database,
  options: CourseFileOptions,
): void {
  registerCourseExport(api, db, options);
  registerCourseFileCheck(api, db, options);
  registerCourseImport(api, db, options);
}
