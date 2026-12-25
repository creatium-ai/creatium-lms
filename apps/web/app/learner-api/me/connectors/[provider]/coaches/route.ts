import { answerCoaches } from '../../../../../_api/connections';
import { learnerRoute } from '../../../../learner-route';

export const POST = learnerRoute<null, { provider: string }>(
  ({ params, body }) => answerCoaches(params.provider, body),
  { body: true },
);
