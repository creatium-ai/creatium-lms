import { openCloudFiles } from '../../../_api/cloud-files';
import { adminRoute } from '../../admin-route';

export const POST = adminRoute(({ body }) => openCloudFiles('lesson', body), {
  body: true,
  paths: true,
});
