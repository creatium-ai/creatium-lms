import { listCloudSources } from '../../_api/cloud-files';
import { adminRoute } from '../admin-route';

export const GET = adminRoute(() => listCloudSources('lesson'));
