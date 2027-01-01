import { handInMyWork, readMyHandIns } from '../../../../../_api/my-hand-ins';
import { learnerRoute } from '../../../../learner-route';

export const GET = learnerRoute<unknown, { attemptId: string }>(({ params }) =>
  readMyHandIns(params.attemptId),
);

export const POST = learnerRoute<unknown, { attemptId: string }>(
  ({ params, body }) => handInMyWork(params.attemptId, body),
  { body: true },
);
