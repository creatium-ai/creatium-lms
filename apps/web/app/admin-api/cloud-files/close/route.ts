import { closeCloudFiles } from '../../../_api/cloud-files';
import { adminRoute } from '../../admin-route';

export const POST = adminRoute(({ body }) => closeCloudFiles('lesson', body), { body: true });
