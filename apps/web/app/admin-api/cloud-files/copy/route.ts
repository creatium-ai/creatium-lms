import { copyCloudFile } from '../../../_api/cloud-files';
import { adminRoute } from '../../admin-route';

export const POST = adminRoute(({ body }, request) => copyCloudFile(body, request.signal), {
  body: true,
  paths: true,
});
