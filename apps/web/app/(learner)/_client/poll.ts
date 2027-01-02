import { AnswerPollResponse, type AnswerPollBody } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/**
 * My answer to a poll. Sent again, it takes the place of the one before. It still
 * arrives when the page is being left right after the press.
 */
export const sendPoll = (
  attemptId: string,
  body: AnswerPollBody,
): Promise<ClientResult<AnswerPollResponse>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/attempts/${attemptId}/poll`,
    body,
    shape: AnswerPollResponse,
    keepalive: true,
  });
