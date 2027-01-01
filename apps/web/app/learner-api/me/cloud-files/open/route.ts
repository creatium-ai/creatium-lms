import { openCloudFiles } from '../../../../_api/cloud-files';
import { learnerRoute } from '../../../learner-route';

export const POST = learnerRoute(({ body }) => openCloudFiles('hand-in', body), {
  body: true,
  paths: true,
});
