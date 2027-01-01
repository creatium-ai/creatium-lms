import {
  BULK_DUE_CHANGED,
  BULK_DUE_LIMITS,
  BULK_DUE_TOO_MANY,
  BulkDueBody,
  BulkDueCheck,
  BulkDueSaved,
  BulkDueCheckBody,
  CourseParams,
} from '@open-lms/contracts';
import {
  changeDueForMany,
  findCourse,
  lookAtDueForMany,
  wholeOrganisation,
  type Database,
  type DueForManyResult,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { mustSeeAmong } from '../progress/must-see.js';
import { noSuchCourse } from './course-shapes.js';
import { duePassed } from './due-errors.js';

const ACCESS = 'enrolments.manage';
const PATH = '/courses/:courseId/due-dates';

const tooMany = (): ApiError => {
  const most = BULK_DUE_LIMITS.changes.toLocaleString('en-US');
  const message = `One change can move the due date of ${most} people at most. Choose fewer.`;
  return new ApiError('validation_failed', message, [{ path: BULK_DUE_TOO_MANY, message }]);
};

const changedSince = (): ApiError => {
  const message = 'These people or their dates were changed since the check. Nothing was saved.';
  return new ApiError('conflict', `${message} Check again.`, [{ path: BULK_DUE_CHANGED, message }]);
};

const REFUSALS: Record<Exclude<DueForManyResult['status'], 'saved'>, () => ApiError> = {
  not_allowed: () => refusalOf('not_allowed'),
  due_passed: duePassed,
  too_many: tooMany,
  changed_since: changedSince,
  busy: () =>
    new ApiError(
      'conflict',
      'Another change is being made right now. Nothing was saved. Try again.',
    ),
};

/** The change as the database takes it. A course, team or group that is not there is a 404. */
async function askedFor(
  db: Database,
  principal: Principal,
  courseId: string,
  { due, who }: BulkDueCheckBody,
) {
  const { organisationId } = principal;
  if (!(await findCourse(db, organisationId, courseId))) {
    throw noSuchCourse();
  }
  if (!('people' in who)) {
    const reader = { principal, scope: wholeOrganisation(organisationId) };
    await mustSeeAmong(db, reader, courseId, who);
  }
  return { courseId, dueAt: due.kind === 'fixed' ? new Date(due.at) : null, who };
}

/** How many people it would change, and how many it leaves alone and why. */
const registerCheck = (api: Api, db: () => Database): void =>
  api.route({
    method: 'post',
    path: `${PATH}/check`,
    access: ACCESS,
    params: CourseParams,
    body: BulkDueCheckBody,
    response: BulkDueCheck,
    errors: ['not_found'],
    handler: async ({ principal, params, body }) => {
      const asked = await askedFor(db(), principal, params.courseId, body);
      const result = await lookAtDueForMany(db(), principal.organisationId, asked);
      if (result.status !== 'looked') {
        throw duePassed();
      }
      if (result.look.changes > BULK_DUE_LIMITS.changes) {
        throw tooMany();
      }
      return result.look;
    },
  });

/** Another due date, or none, for all of them at once or for nobody. */
export function registerBulkDue(api: Api, db: () => Database): void {
  registerCheck(api, db);
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    body: BulkDueBody,
    response: BulkDueSaved,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId, log }) => {
      const { courseId } = params;
      const asked = await askedFor(db(), principal, courseId, body);
      const actor = actorOf(principal, requestId);
      const change = { ...asked, seen: body.seen, limit: BULK_DUE_LIMITS.changes };
      const result = await changeDueForMany(db(), actor, peoplePolicy(ACCESS), change);
      if (result.status !== 'saved') {
        throw REFUSALS[result.status]();
      }
      const { changed, keepEarlier, left } = result;
      log({ level: 'info', msg: 'due dates of a course changed together', courseId, changed });
      return { changed, keepEarlier, left };
    },
  });
}
