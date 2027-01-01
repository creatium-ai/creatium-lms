import {
  CatalogSettings,
  CourseParams,
  JoinByCode,
  JoinCodeRenewal,
  JoinedByCode,
  joinCodeOf,
} from '@open-lms/contracts';
import { joinByCode, renewJoinCode, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import type { Api } from '../http/route.js';
import { attemptCap, type AttemptCap } from '../invites/attempts.js';
import { actorOf } from '../people/answer.js';
import { noSuchCourse } from './course-shapes.js';

const MINUTE_MS = 60_000;
/** Only wrong codes count: a whole company can join in the same minute with the right one. */
const PERSON = { most: 10, windowMs: 15 * MINUTE_MS };
const COMPANY = { most: 200, windowMs: 15 * MINUTE_MS };

/** The same for a code that never was, an old one, and a course that is not for this person. */
const opensNothing = () => new ApiError('not_found', 'This code opens no course');

function take(cap: AttemptCap, key: string): void {
  if (!cap.take(key)) {
    throw new ApiError('too_many_requests', 'Too many tries. Wait a few minutes.', undefined, {
      retryAfterMs: cap.waitMs(key),
    });
  }
}

function renewal(api: Api, db: () => Database) {
  api.route({
    method: 'post',
    path: '/courses/:courseId/catalog/code',
    access: 'enrolments.manage',
    params: CourseParams,
    body: JoinCodeRenewal,
    response: CatalogSettings,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const saved = await renewJoinCode(db(), actorOf(principal, requestId), {
        courseId: params.courseId,
        was: body.was,
      });
      if (!saved) {
        throw noSuchCourse();
      }
      if (saved === 'changed_meanwhile') {
        throw changedMeanwhile('the code of this course', ['code']);
      }
      return saved;
    },
  });
}

function joining(api: Api, db: () => Database) {
  const people = attemptCap(PERSON);
  const companies = attemptCap(COMPANY);
  api.route({
    method: 'post',
    path: '/me/catalog/code',
    access: 'signed-in',
    body: JoinByCode,
    response: JoinedByCode,
    errors: ['not_found', 'too_many_requests'],
    handler: async ({ principal, requestId, body }) => {
      const { id, organisationId } = principal;
      // Counted before the code is looked up, so many tries at once are not one.
      take(people, id);
      take(companies, organisationId);
      const code = joinCodeOf(body.code);
      const who = { id, organisationId, requestId };
      const joined = code && (await joinByCode(db(), who, { code, courseId: body.courseId }));
      if (!joined) {
        throw opensNothing();
      }
      people.giveBack(id);
      companies.giveBack(organisationId);
      return joined;
    },
  });
}

/** The code of a course: another one for who manages it, and the way in for who has it. */
export function registerJoinByCode(api: Api, db: () => Database) {
  renewal(api, db);
  joining(api, db);
}
