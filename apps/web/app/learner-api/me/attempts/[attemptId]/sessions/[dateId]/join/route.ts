import { joinMySession } from '../../../../../../../_api/my-sessions';
import { learnerRoute } from '../../../../../../learner-route';

export const POST = learnerRoute<unknown, { attemptId: string; dateId: string }>(({ params }) =>
  joinMySession(params),
);
