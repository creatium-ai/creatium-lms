import { chooseMySession, readMySessions } from '../../../../../_api/my-sessions';
import { learnerRoute } from '../../../../learner-route';

export const GET = learnerRoute<unknown, { attemptId: string }>(({ params }) =>
  readMySessions(params.attemptId),
);

export const PUT = learnerRoute<unknown, { attemptId: string }>(
  ({ params, body }) => chooseMySession(params.attemptId, body),
  { body: true },
);
