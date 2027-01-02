import { answerTeamRequest } from '../../../../../_api/team-requests';
import { learnerRoute } from '../../../../learner-route';

export const POST = learnerRoute<unknown, { requestId: string }>(
  ({ params, body }) => answerTeamRequest(params.requestId, body),
  { body: true },
);
