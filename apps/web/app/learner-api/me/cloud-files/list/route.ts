import { listCloudFiles } from '../../../../_api/cloud-files';
import { learnerRoute } from '../../../learner-route';

export const POST = learnerRoute(({ body }) => listCloudFiles('hand-in', body), {
  body: true,
  paths: true,
});
