import {
  SignedResultBody,
  SignedResultParams,
  SignedResultResponse,
  type ErrorCode,
} from '@open-lms/contracts';
import { recordSignedResult, type Database, type PlayedContent } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { launchTargetOf } from '../modules/context/launch-target.js';
import { RESULT_PATH } from '../modules/context/result-url.js';
import { linkTargetOf, type Scoring } from '../modules/context/scored-link.js';
import { verifySignedResult, type ResultRefusal } from '../modules/context/signed-result.js';
import { limitTries } from '../move/from-new-lms.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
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

const TRY_AGAIN: Partial<Record<ResultRefusal, string>> = {
  keys_unavailable: 'The keys of the sender could not be read. Try again later.',
  unknown_key: 'The keys of the sender do not hold this key id yet. Try again later.',
};

function notTaken(reason: ResultRefusal): ApiError {
  const later = TRY_AGAIN[reason];
  return later
    ? new ApiError('provider_unavailable', later)
    : new ApiError('unauthenticated', 'This result is not signed for this launch');
}

const ERRORS: ErrorCode[] = [
  'unauthenticated',
  'company_closed',
  'not_found',
  'not_enrolled',
  'deactivated',
  'course_not_published',
  'access_ended',
  'too_many_requests',
  'provider_unavailable',
];

/**
 * Refused results from one address in a quarter of an hour. A good one is never counted: one server
 * may send for everyone in a company.
 */
const MOST_REFUSED = 3000;

/** Registered only when the install names who may send results. */
export function registerSignedResultRoute(api: Api, db: () => Database, scoring: Scoring): void {
  const countRefused = limitTries(MOST_REFUSED);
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
    bodySize: 'small',
    response: SignedResultResponse,
    errors: ERRORS,
    handler: async ({ params, body, clientAddress, log }) => {
      const check = { ...scoring, launch: params, now: new Date() };
      const verdict = await verifySignedResult(body.result, check);
      if (!verdict.ok) {
        countRefused(clientAddress);
        log({ level: 'info', msg: 'signed result refused', ...params, reason: verdict.reason });
        throw notTaken(verdict.reason);
      }
      const { score, signedAt } = verdict;
      const about = { ...params, score, signedAt };
      const result = await recordSignedResult(db(), { ...about, isFrom: isFrom(verdict) });
      if (result.status !== 'recorded') {
        countRefused(clientAddress);
        log({ level: 'info', msg: 'signed result refused', ...params, reason: result.status });
        throw REFUSED[result.status]();
      }
      const { courseId: itemId, organisationId } = result;
      const ids = { ...params, itemId, organisationId };
      log({ level: 'info', msg: 'signed result recorded', ...ids, scored: score !== null });
      await afterLearning(log, result.events, giveNextIn(db()));
      return { recorded: true as const };
    },
  });
}
