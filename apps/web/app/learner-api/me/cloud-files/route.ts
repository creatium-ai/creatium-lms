import { listCloudSources } from '../../../_api/cloud-files';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute(() => listCloudSources('hand-in'));
