import { recordResult } from '../../../../../_api/learning';
import { learnerRoute } from '../../../../learner-route';

export const POST = learnerRoute<unknown, { launchId: string }>(
  ({ params, body }) => recordResult(params.launchId, body),
  { body: true },
);
