import { closeCloudFiles } from '../../../../_api/cloud-files';
import { learnerRoute } from '../../../learner-route';

export const POST = learnerRoute(({ body }) => closeCloudFiles('hand-in', body), { body: true });
