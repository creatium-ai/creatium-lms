import { openCloudFiles } from '../../../_api/cloud-files';
import { adminRoute } from '../../admin-route';

export const POST = adminRoute(({ body }) => openCloudFiles(body), { body: true, paths: true });
