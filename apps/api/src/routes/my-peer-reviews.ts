import {
  AttemptParams,
  MyHandIns,
  MyPeerReviewParams,
  SendPeerReviewBody,
} from '@open-lms/contracts';
import { type Database, type PeerResult, sendReview, takeWork } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { ownAttempt } from '../learning/own-attempt.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { toMyHandIns } from './hand-in-shapes.js';
import { REFUSED } from './learning-refusals.js';

const PATH = '/me/attempts/:attemptId/peer-reviews';
const conflict = (message: string) => () => new ApiError('conflict', message);

const NOT_DONE = {
  ...REFUSED,
  not_assignment: conflict('Learners do not review this assignment'),
  taken_away: conflict('A trainer took this review away'),
  sent: conflict('This review was sent already'),
  other_questions: conflict('The questions changed, so nothing was sent'),
};

function foundOrRefuse(result: PeerResult) {
  if (result.status !== 'found') {
    throw NOT_DONE[result.status]();
  }
  return result;
}

/** The work of others that I review. Whose it is, no answer says. */
export function registerMyPeerReviews(api: Api, db: () => Database): void {
  /** Gives me one work to review, or the one I have already. */
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    response: MyHandIns,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params }) =>
      toMyHandIns(
        foundOrRefuse(
          await takeWork(db(), {
            ...params,
            ...(await ownAttempt(db(), principal, params.attemptId)),
          }),
        ),
      ),
  });

  /** Sends my review, once. */
  api.route({
    method: 'post',
    path: `${PATH}/:reviewId`,
    access: 'signed-in',
    params: MyPeerReviewParams,
    body: SendPeerReviewBody,
    response: MyHandIns,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, log }) => {
      const sent = { ...params, ...(await ownAttempt(db(), principal, params.attemptId)), ...body };
      const result = foundOrRefuse(await sendReview(db(), sent));
      await afterLearning(log, result.events, giveNextIn(db()));
      return toMyHandIns(result);
    },
  });
}
