import { answerMyQuestion } from '../../../../../../../_api/my-questions';
import { learnerRoute } from '../../../../../../learner-route';

export const POST = learnerRoute<unknown, { attemptId: string; tryId: string }>(
  ({ params, body }) => answerMyQuestion(params, body),
  { body: true },
);
