import { takePeerWork } from '../../../../../_api/my-hand-ins';
import { learnerRoute } from '../../../../learner-route';

export const POST = learnerRoute<unknown, { attemptId: string }>(({ params }) =>
  takePeerWork(params.attemptId),
);
