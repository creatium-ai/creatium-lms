import type { MyHandInFileParams, MyHandIns } from '@open-lms/contracts';
import { copyHandInCloudFile } from '../../../../../../../_api/cloud-files';
import { learnerRoute } from '../../../../../../learner-route';

export const POST = learnerRoute<MyHandIns, MyHandInFileParams>(
  ({ params, body }, request) => copyHandInCloudFile(params, body, request.signal),
  { body: true, paths: true },
);
