import {
  FinishLtiVisit,
  LtiSharedCourseParams,
  LtiVisit,
  LtiVisitStarted,
  StartLtiVisit,
} from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { windowLimiter, type LtiContext } from '../lti/context.js';
import { beginVisit, endVisit, knownOrigin } from '../lti/shared-visit.js';

const PATH = '/from-other-lms/:sharedId';
/** A whole class may start at once behind one school address, and each way in takes two calls. */
const PER_MINUTE = 600;
const MINUTE_MS = 60_000;

const POST = {
  method: 'post',
  access: 'public',
  cacheControl: 'no-store',
  params: LtiSharedCourseParams,
} as const;
const MAY_FAIL = ['not_found', 'conflict', 'too_many_requests', 'lti_unavailable'] as const;

/**
 * The way in for people of another LMS. The web server calls both, for a browser that has not
 * signed in, so each checks everything by itself.
 */
export function registerLtiVisitRoutes(
  api: Api,
  lti: () => LtiContext,
  webOrigin: string | undefined,
): void {
  const mayCall = windowLimiter(PER_MINUTE, MINUTE_MS);
  // One limit for each shared course.
  const limit = (sharedId: string, address: string): void => {
    if (!mayCall(`${sharedId.toLowerCase()} ${address}`)) {
      throw new ApiError('too_many_requests', 'Too many requests. Please try again later.');
    }
  };
  api.route({
    ...POST,
    path: `${PATH}/start`,
    body: StartLtiVisit,
    response: LtiVisitStarted,
    errors: [...MAY_FAIL],
    handler: ({ params: { sharedId }, body, clientAddress, log }) => {
      limit(sharedId, clientAddress);
      return beginVisit({ lti: lti(), webOrigin: knownOrigin(webOrigin), sharedId, log }, body);
    },
  });
  api.route({
    ...POST,
    path: `${PATH}/finish`,
    body: FinishLtiVisit,
    response: LtiVisit,
    errors: [...MAY_FAIL, 'deactivated', 'company_people_limit'],
    handler: ({ params: { sharedId }, body, clientAddress, log }) => {
      limit(sharedId, clientAddress);
      return endVisit({ lti: lti(), webOrigin: knownOrigin(webOrigin), sharedId, log }, body);
    },
  });
}
