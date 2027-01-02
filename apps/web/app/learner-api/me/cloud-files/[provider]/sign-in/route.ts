import type { ConnectorSignIn } from '@open-lms/contracts';
import { startCloudSignIn } from '../../../../../_api/cloud-files';
import { learnerRoute } from '../../../../learner-route';

export const POST = learnerRoute<ConnectorSignIn, { provider: string }>(({ params }) =>
  startCloudSignIn('hand-in', params.provider),
);
