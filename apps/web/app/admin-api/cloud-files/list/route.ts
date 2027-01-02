import { listCloudFiles } from '../../../_api/cloud-files';
import { adminRoute } from '../../admin-route';

export const POST = adminRoute(({ body }) => listCloudFiles('lesson', body), {
  body: true,
  paths: true,
});
