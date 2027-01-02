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
import { scopeOf, type UnitAccess } from '../http/access.js';
import { type Api, changesOverUnits, overUnits } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { EnrolmentListKey, noSuchCourse } from './course-shapes.js';
import { toCourseEntry } from './entry-shapes.js';

// Entries say who wrote what, so they are for someone who works on courses and may also see how
// everyone in the company is doing. Making the form is not enough, and neither is a unit. Someone
// who only audits reads them, and lets nothing in or out.
const ACCESS = 'courses.manage';
const SEES = overUnits('progress.read');
const CHANGES = changesOverUnits('progress.read');

const overEveryone = (principal: Principal, rule: UnitAccess): boolean =>
  scopeOf(principal, rule)?.units === 'all';

function mustHold(principal: Principal, rule: UnitAccess): void {
  if (!overEveryone(principal, rule)) {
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
      mustHold(principal, SEES);
      const after = decodeCursor(EnrolmentListKey, cursor);
      const { organisationId } = principal;
      const page = await listCourseEntries(db(), { organisationId, ...params, ...query, after });
      if (!page) {
        throw noSuchCourse();
      }
      return {
        items: page.items.map(toCourseEntry),
        nextCursor: encodeCursor(page.next),
        canChange: overEveryone(principal, CHANGES),
      };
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
      mustHold(principal, CHANGES);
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
      mustHold(principal, CHANGES);
      const { status } = await removeEntry(db(), actorOf(principal, requestId), params);
      if (status !== 'removed') {
        throw noSuchEntry();
      }
      return null;
    },
  });
}
