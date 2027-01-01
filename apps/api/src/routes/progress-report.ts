import { type Request, type Response } from 'express';
import { z } from 'zod';
import {
  AllLearnersFileQuery,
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
  recordAllLearnersFile,
  recordLearnersFile,
  type Database,
  type UnitScope,
} from '@open-lms/db';
import { decodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { CSV_TYPE, sendCsv } from '../http/csv.js';
import { overUnits, type Api } from '../http/route.js';
import { actorOf, NO_SUCH_PERSON } from '../people/answer.js';
import { allLearnersFile, learnersFile } from '../progress/learners-file.js';
import { learnersPage, progressPage } from '../progress/learners-page.js';
import { mustSee, mustSeeAmong } from '../progress/must-see.js';
import { registerAtRiskRoute } from './at-risk.js';
import { coursePage } from './course-page.js';
import { EnrolmentListKey } from './course-shapes.js';
import { registerHandIns } from './hand-ins.js';
import { registerLessonHistory } from './lesson-history.js';
import { courseLearnersTool, courseProgressTool, personProgressTool } from './progress-tools.js';

// Someone who holds it over a unit reads about the people in it and below it, and nobody else:
// no name, no count and no course that only others have.
const ACCESS = overUnits('progress.read');

async function reportPage(
  db: Database,
  scope: UnitScope,
  { unit, ...query }: ReportCourseListQuery,
) {
  await mustSee(db, scope, unit);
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
    mcp: courseProgressTool,
    // The response shape keeps only what a progress reader may see of a course.
    handler: ({ scope, query }) => reportPage(db(), scope, query),
  });

  /**
   * Reports and certificates use this list of everyone ever enrolled in the course.
   * Readers can filter by progress, team or group.
   */
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/learners',
    access: ACCESS,
    params: CourseParams,
    query: CourseLearnersQuery,
    response: CourseProgress,
    mcp: courseLearnersTool,
    handler: async ({ principal, scope, params, query: { cursor, ...query } }) => {
      await mustSeeAmong(db(), { principal, scope }, params.courseId, query);
      const after = decodeCursor(EnrolmentListKey, cursor);
      return learnersPage(db(), {
        scope,
        courseId: params.courseId,
        ...query,
        after,
        includeRemovalReview: principal.permissions.includes('enrolments.manage'),
      });
    },
  });
}

const A_FILE = {
  response: z.string(),
  sends: [CSV_TYPE],
  statuses: [200],
  send: (csv: string, _req: Request, res: Response) =>
    Promise.resolve(sendCsv(res, 'learners.csv', csv)),
  cacheControl: 'no-store',
} as const;

/** The same people as the list, for the same readers, as one file. That one took it is recorded. */
function registerLearnersFile(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/learners/export',
    access: ACCESS,
    params: CourseParams,
    query: LearnersFileQuery,
    ...A_FILE,
    errors: ['not_found'],
    handler: async ({ principal, scope, params: { courseId }, query, requestId }) => {
      const named = await mustSeeAmong(db(), { principal, scope }, courseId, query);
      const { csv, rows } = await learnersFile(db(), { scope, courseId, ...query });
      const { status: filter, unitId, groupId } = query;
      const details = { filter, rows: String(rows), unitId, groupId, ...named };
      await recordLearnersFile(db(), actorOf(principal, requestId), courseId, details);
      return csv;
    },
  });
}

/** The people of every course, or of one team in every course, as one file. */
function registerAllLearnersFile(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/progress/learners/export',
    access: ACCESS,
    query: AllLearnersFileQuery,
    ...A_FILE,
    errors: ['not_found'],
    handler: async ({ principal, scope, query: { status, unit }, requestId }) => {
      await mustSee(db(), scope, unit);
      const { csv, rows } = await allLearnersFile(db(), { scope, unitId: unit, status });
      const details = { filter: status, lines: String(rows), unitId: unit };
      await recordAllLearnersFile(db(), actorOf(principal, requestId), details);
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
    mcp: personProgressTool,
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
  registerLessonHistory(api, db);
  registerHandIns(api, db);
  registerLearnersFile(api, db);
  registerAllLearnersFile(api, db);
  registerPersonReport(api, db);
  registerAtRiskRoute(api, db);
}
