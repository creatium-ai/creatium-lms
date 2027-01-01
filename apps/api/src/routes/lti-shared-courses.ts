import { z } from 'zod';
import {
  AddLtiSharedCourse,
  ChangeLtiSharedCourse,
  LtiSharedCourse,
  LtiSharedCourseList,
  LtiSharedCourseParams,
  type LtiOtherLms,
} from '@open-lms/contracts';
import {
  addLtiSharedCourse,
  changeLtiSharedCourse,
  listLtiSharedCourses,
  removeLtiSharedCourse,
  type Database,
  type LtiSharedChange,
  type LtiSharedCourseRow,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { knownOrigin, sharedAddress } from '../lti/shared-visit.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { forbidden } from './lti-tool-refusals.js';
import { checkHttps } from './lti-tool-shapes.js';
import { registerLtiVisitRoutes } from './lti-visits.js';

const PATH = '/admin/lti/shared-courses';
const ONE = `${PATH}/:sharedId`;
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);

const noSuch = () => new ApiError('not_found', 'There is no such shared course');
const REFUSED = {
  not_allowed: forbidden,
  not_found: noSuch,
  changed_meanwhile: () => changedMeanwhile('this shared course', []),
  not_published: () => new ApiError('course_not_published', 'Publish this course first'),
  removed: () => new ApiError('conflict', 'What was added with this key has been removed'),
};

const otherLmsOf = (row: LtiSharedCourseRow): LtiOtherLms | null =>
  // The table keeps all six or none.
  row.issuer === null
    ? null
    : ({
        issuer: row.issuer,
        clientId: row.clientId,
        deploymentId: row.deploymentId,
        authenticationUrl: row.authenticationUrl,
        tokenUrl: row.tokenUrl,
        jwksUrl: row.jwksUrl,
      } as LtiOtherLms);

/** Everything a shape needs besides the row. Asked first, so nothing is saved that can't be shown. */
function shaper(lti: () => LtiContext, webOrigin: string | undefined) {
  const { publicUrl } = lti().settings;
  const origin = knownOrigin(webOrigin);
  return (row: LtiSharedCourseRow): LtiSharedCourse => ({
    id: row.id,
    name: row.name,
    course: { id: row.courseId, title: row.courseTitle },
    otherLms: otherLmsOf(row),
    sendScores: row.sendScores,
    ours: {
      loginUrl: sharedAddress(origin, row.id, 'login'),
      launchUrl: sharedAddress(origin, row.id, 'launch'),
      jwksUrl: `${publicUrl}/lti/jwks/${row.id}`,
    },
    updatedAt: row.updatedAt.toISOString(),
  });
}

function savedRow(result: LtiSharedChange): LtiSharedCourseRow {
  if (result.status !== 'saved') {
    throw REFUSED[result.status]();
  }
  return result.shared;
}

function registerChange(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
  webOrigin: string | undefined,
): void {
  api.route({
    method: 'patch',
    path: ONE,
    access: ACCESS,
    params: LtiSharedCourseParams,
    body: ChangeLtiSharedCourse,
    response: LtiSharedCourse,
    errors: ['not_found', 'conflict', 'lti_unavailable'],
    handler: async ({ principal, requestId, params, body }) => {
      const show = shaper(lti, webOrigin);
      const { authenticationUrl, tokenUrl, jwksUrl } = body.otherLms ?? {};
      checkHttps(
        {
          'otherLms.authenticationUrl': authenticationUrl,
          'otherLms.tokenUrl': tokenUrl,
          'otherLms.jwksUrl': jwksUrl,
        },
        lti().settings,
      );
      const actor = actorOf(principal, requestId);
      return show(
        savedRow(await changeLtiSharedCourse(db(), actor, policy, params.sharedId, body)),
      );
    },
  });
}

function registerRemoval(api: Api, db: () => Database): void {
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: LtiSharedCourseParams,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params }) => {
      const actor = actorOf(principal, requestId);
      const result = await removeLtiSharedCourse(db(), actor, policy, params.sharedId);
      if (result !== 'removed') {
        throw REFUSED[result]();
      }
      return null;
    },
  });
}

/** Courses of ours that people open from another LMS, which is an LTI platform to us. */
export function registerLtiSharedCourseRoutes(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
  webOrigin: string | undefined,
): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: LtiSharedCourseList,
    errors: ['conflict', 'lti_unavailable'],
    handler: async ({ principal }) => {
      const show = shaper(lti, webOrigin);
      return { items: (await listLtiSharedCourses(db(), principal.organisationId)).map(show) };
    },
  });
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    body: AddLtiSharedCourse,
    response: LtiSharedCourse,
    status: 201,
    errors: ['not_found', 'conflict', 'course_not_published', 'lti_unavailable'],
    handler: async ({ principal, requestId, body }) => {
      const show = shaper(lti, webOrigin);
      const actor = actorOf(principal, requestId);
      const added = { ...body, key: await lti().keys.newKey() };
      return show(savedRow(await addLtiSharedCourse(db(), actor, policy, added)));
    },
  });
  registerChange(api, db, lti, webOrigin);
  registerRemoval(api, db);
  registerLtiVisitRoutes(api, lti, webOrigin);
}
