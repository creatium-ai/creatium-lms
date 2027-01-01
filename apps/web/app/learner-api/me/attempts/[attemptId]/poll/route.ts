import { answerPoll } from '../../../../../_api/my-poll';
import { learnerRoute } from '../../../../learner-route';

export const POST = learnerRoute<unknown, { attemptId: string }>(
  ({ params, body }) => answerPoll(params.attemptId, body),
  { body: true },
);
