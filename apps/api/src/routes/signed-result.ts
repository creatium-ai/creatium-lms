import { SignedResultBody, SignedResultParams, SignedResultResponse } from '@open-lms/contracts';
import { recordSignedResult, type Database, type PlayedContent } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { launchTargetOf } from '../modules/context/launch-target.js';
import { RESULT_PATH } from '../modules/context/result-url.js';
import { linkTargetOf, type Scoring } from '../modules/context/scored-link.js';
import { verifySignedResult, type ResultRefusal } from '../modules/context/signed-result.js';
import { REFUSED } from './learning-refusals.js';

interface Sender {
  origin: string;
  target: string;
}

/** The site and the id there that a launch of this content opened. */
function openedAt(played: PlayedContent): Sender | undefined {
  if (played.kind === 'link' && played.contentUrl) {
    const url = new URL(played.contentUrl);
    return { origin: url.origin, target: linkTargetOf(url) };
  }
  const target = launchTargetOf(played);
  return target && { origin: target.audience, target: target.targetId };
}

// A site may send results for what it runs, and for nothing another site runs.
const isFrom =
  ({ origin, target }: Sender) =>
  (played: PlayedContent): boolean => {
    const opened = openedAt(played);
    return opened?.origin === origin && opened.target === target;
  };

const notTaken = (reason: ResultRefusal): ApiError =>
  reason === 'keys_unavailable'
    ? new ApiError('provider_unavailable', 'The keys of the sender could not be read. Try again.')
    : new ApiError('unauthenticated', 'This result is not signed for this launch');

/** Registered only when the install names who may send results. */
export function registerSignedResultRoute(api: Api, db: () => Database, scoring: Scoring): void {
  /**
   * The server of a coach, roleplay or assessment says how a session went. The signature is the
   * credential: it is made for one launch, by a site this install trusts. Sending it again is safe.
   */
  api.route({
    method: 'post',
    path: RESULT_PATH,
    access: 'public',
    params: SignedResultParams,
    body: SignedResultBody,
    response: SignedResultResponse,
    errors: [
      'unauthenticated',
      'company_closed',
      'not_found',
      'not_enrolled',
      'deactivated',
      'course_not_published',
      'provider_unavailable',
    ],
    handler: async ({ params, body, log }) => {
      const check = { ...scoring, launch: params, now: new Date() };
      const verdict = await verifySignedResult(body.result, check);
      if (!verdict.ok) {
        log({ level: 'info', msg: 'signed result refused', ...params, reason: verdict.reason });
        throw notTaken(verdict.reason);
      }
      const { score, signedAt } = verdict;
      const about = { ...params, score, signedAt };
      const result = await recordSignedResult(db(), { ...about, isFrom: isFrom(verdict) });
      if (result.status !== 'recorded') {
        log({ level: 'info', msg: 'signed result refused', ...params, reason: result.status });
        throw REFUSED[result.status]();
      }
      const { courseId: itemId, organisationId } = result;
      const ids = { ...params, itemId, organisationId };
      log({ level: 'info', msg: 'signed result recorded', ...ids, scored: score !== null });
      return { recorded: true as const };
    },
  });
}
