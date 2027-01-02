import { beginMyTry, readMyQuestions } from '../../../../../_api/my-questions';
import { learnerRoute } from '../../../../learner-route';

export const GET = learnerRoute<unknown, { attemptId: string }>(({ params }) =>
  readMyQuestions(params.attemptId),
);

export const POST = learnerRoute<unknown, { attemptId: string }>(({ params }) =>
  beginMyTry(params.attemptId),
);
