import {
  ApproveEntryBody,
  CourseEntries,
  CourseEntriesQuery,
  CourseEntry,
  CourseEntryParams,
  CourseParams,
} from '@open-lms/contracts';
import {
  approveEntry,
  type ApproveResult,
  type Database,
  listCourseEntries,
  removeEntry,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { EnrolmentListKey, noSuchCourse } from './course-shapes.js';
import { toCourseEntry } from './entry-shapes.js';

// Entries say who wrote what, so they are for someone who works on courses and may also see how
// everyone in the company is doing. Making the form is not enough.
const ACCESS = 'courses.manage';
function mustSeeProgress({ permissions }: Principal): void {
  if (!permissions.includes('progress.read')) {
    throw refusalOf('not_allowed');
  }
}
const PATH = '/courses/:courseId/entries';

const noSuchEntry = () => new ApiError('not_found', 'There is no such entry');
const NOT_APPROVED: Record<Exclude<ApproveResult['status'], 'saved'>, () => ApiError> = {
  not_found: noSuchEntry,
  not_published: () => new ApiError('course_not_published', 'Publish the course to approve this'),
  changed: () => new ApiError('conflict', 'Its writer changed this entry, so it was not approved'),
};

function registerReading(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    query: CourseEntriesQuery,
    response: CourseEntries,
    errors: ['not_found'],
    handler: async ({ principal, params, query: { cursor, ...query } }) => {
      mustSeeProgress(principal);
      const after = decodeCursor(EnrolmentListKey, cursor);
      const { organisationId } = principal;
      const page = await listCourseEntries(db(), { organisationId, ...params, ...query, after });
      if (!page) {
        throw noSuchCourse();
      }
      return { items: page.items.map(toCourseEntry), nextCursor: encodeCursor(page.next) };
    },
  });
}

/** What people added to the collections of a course, for those who manage courses and see progress. */
export function registerCourseEntries(api: Api, db: () => Database): void {
  registerReading(api, db);

  /** Lets an entry in, as the caller read it. It can complete the lesson of who wrote it. */
  api.route({
    method: 'post',
    path: `${PATH}/:entryId/approve`,
    access: ACCESS,
    params: CourseEntryParams,
    body: ApproveEntryBody,
    response: CourseEntry,
    errors: ['not_found', 'course_not_published', 'conflict'],
    handler: async ({ principal, params, body, requestId, log }) => {
      mustSeeProgress(principal);
      const asked = { ...params, was: new Date(body.was) };
      const result = await approveEntry(db(), actorOf(principal, requestId), asked);
      if (result.status !== 'saved') {
        throw NOT_APPROVED[result.status]();
      }
      await afterLearning(log, result.events, giveNextIn(db()));
      return toCourseEntry(result.entry);
    },
  });

  api.route({
    method: 'delete',
    path: `${PATH}/:entryId`,
    access: ACCESS,
    params: CourseEntryParams,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, params, requestId }) => {
      mustSeeProgress(principal);
      const { status } = await removeEntry(db(), actorOf(principal, requestId), params);
      if (status !== 'removed') {
        throw noSuchEntry();
      }
      return null;
    },
  });
}
