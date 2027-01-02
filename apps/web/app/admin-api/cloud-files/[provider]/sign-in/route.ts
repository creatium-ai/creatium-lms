import type { ConnectorSignIn } from '@open-lms/contracts';
import { startCloudSignIn } from '../../../../_api/cloud-files';
import { adminRoute } from '../../../admin-route';

export const POST = adminRoute<ConnectorSignIn, { provider: string }>(({ params }) =>
  startCloudSignIn('lesson', params.provider),
);
