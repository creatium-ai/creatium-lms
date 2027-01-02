import { AnswerPollBody, AnswerPollResponse, AttemptParams } from '@open-lms/contracts';
import { answerPoll, type Database, type PollRefusal } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { ownAttempt } from '../learning/own-attempt.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { toAttemptProgress } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

const NOT_KEPT: Record<Exclude<PollRefusal, keyof typeof REFUSED>, () => ApiError> = {
  poll_changed: () =>
    new ApiError('conflict', 'This poll was changed just now. Look at it again, then answer.'),
  one_answer: () => new ApiError('conflict', 'This poll takes one answer'),
};
const refusalOf = (status: PollRefusal): ApiError => ({ ...REFUSED, ...NOT_KEPT })[status]();

/**
 * My answer to a poll that I opened: a first one completes the lesson, and a later one takes its
 * place. What was picked is in the answer to me, and never in a log.
 */
export function registerMyPoll(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/me/attempts/:attemptId/poll',
    access: 'signed-in',
    params: AttemptParams,
    body: AnswerPollBody,
    response: AnswerPollResponse,
    handler: async ({ principal, params: { attemptId }, body, log }) => {
      const result = await answerPoll(db(), {
        ...(await ownAttempt(db(), principal, attemptId)),
        ...body,
      });
      if (result.status !== 'ok') {
        throw refusalOf(result.status);
      }
      await afterLearning(log, result.attempt.events, giveNextIn(db()));
      return { attempt: toAttemptProgress(result.attempt), poll: result.poll };
    },
  });
}
