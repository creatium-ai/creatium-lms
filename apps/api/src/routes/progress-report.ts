import { z } from 'zod';
import {
  CourseLearnersQuery,
  CourseParams,
  CourseProgress,
  CourseProgressQuery,
  LearnersFileQuery,
  PersonCourseList,
  PersonParams,
  ReportCourseList,
  ReportCourseListQuery,
} from '@open-lms/contracts';
import {
  countCourseProgress,
  listPersonCourses,
  recordLearnersFile,
  unitVisible,
  type Database,
  type UnitScope,
} from '@open-lms/db';
import { decodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { CSV_TYPE, sendCsv } from '../http/csv.js';
import { overUnits, type Api } from '../http/route.js';
import { actorOf, NO_SUCH_PERSON } from '../people/answer.js';
import { learnersFile } from '../progress/learners-file.js';
import { learnersPage, progressPage } from '../progress/learners-page.js';
import { coursePage } from './course-page.js';
import { EnrolmentListKey } from './course-shapes.js';
import { noUnit } from './org-tree-answers.js';

// Someone who holds it over a unit reads about the people in it and below it, and nobody else:
// no name, no count and no course that only others have.
const ACCESS = overUnits('progress.read');

async function reportPage(
  db: Database,
  scope: UnitScope,
  { unit, ...query }: ReportCourseListQuery,
) {
  if (unit !== undefined && !(await unitVisible(db, scope, unit))) {
    throw noUnit();
  }
  const { items, nextCursor } = await coursePage(db, scope.organisationId, query, scope);
  const ids = items.map((course) => course.id);
  const countsOf = await countCourseProgress(db, scope, ids, unit);
  return { items: items.map((course) => ({ ...course, ...countsOf(course.id) })), nextCursor };
}

function registerCourseReports(api: Api, db: () => Database): void {
  /**
   * The courses to report on, each with how many learn it and completed it, for people who read
   * progress but do not manage courses.
   */
  api.route({
    method: 'get',
    path: '/progress/courses',
    access: ACCESS,
    query: ReportCourseListQuery,
    response: ReportCourseList,
    // The response shape keeps only what a progress reader may see of a course.
    handler: ({ scope, query }) => reportPage(db(), scope, query),
  });

  /**
   * The people of a course and how far they are: everyone ever enrolled, or only those who
   * finished, did not, or are late. Reports and certificates read it.
   */
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/learners',
    access: ACCESS,
    params: CourseParams,
    query: CourseLearnersQuery,
    response: CourseProgress,
    handler: ({ scope, params, query }) =>
      learnersPage(db(), {
        scope,
        courseId: params.courseId,
        status: query.status,
        after: decodeCursor(EnrolmentListKey, query.cursor),
        limit: query.limit,
      }),
  });
}

/** The same people as the list, for the same readers, as one file. That one took it is recorded. */
function registerLearnersFile(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/learners/export',
    access: ACCESS,
    params: CourseParams,
    query: LearnersFileQuery,
    response: z.string(),
    errors: ['not_found'],
    sends: [CSV_TYPE],
    statuses: [200],
    send: (csv, _req, res) => Promise.resolve(sendCsv(res, 'learners.csv', csv)),
    cacheControl: 'no-store',
    handler: async ({ principal, scope, params: { courseId }, query, requestId }) => {
      const { csv, rows } = await learnersFile(db(), { scope, courseId, status: query.status });
      const details = { filter: query.status, rows: String(rows) };
      await recordLearnersFile(db(), actorOf(principal, requestId), courseId, details);
      return csv;
    },
  });
}

function registerPersonReport(api: Api, db: () => Database): void {
  /** Every course one person is or was enrolled in and how far they are, newest first. */
  api.route({
    method: 'get',
    path: '/progress/people/:id/courses',
    access: ACCESS,
    params: PersonParams,
    query: CourseProgressQuery,
    response: PersonCourseList,
    errors: ['not_found'],
    handler: async ({ scope, params, query }) => {
      const page = await listPersonCourses(db(), {
        scope,
        userId: params.id,
        after: decodeCursor(EnrolmentListKey, query.cursor),
        limit: query.limit,
      });
      if (!page) {
        throw new ApiError('not_found', NO_SUCH_PERSON);
      }
      return progressPage(db(), scope, page);
    },
  });
}

export function registerProgressReportRoutes(api: Api, db: () => Database): void {
  registerCourseReports(api, db);
  registerLearnersFile(api, db);
  registerPersonReport(api, db);
}
