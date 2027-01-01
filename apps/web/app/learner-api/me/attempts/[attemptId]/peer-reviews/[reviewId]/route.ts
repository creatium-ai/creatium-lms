import { sendPeerReview } from '../../../../../../_api/my-hand-ins';
import { learnerRoute } from '../../../../../learner-route';

export const POST = learnerRoute<unknown, { attemptId: string; reviewId: string }>(
  ({ params, body }) => sendPeerReview(params, body),
  { body: true },
);
