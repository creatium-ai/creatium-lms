import { listMyConnections } from '../../../_api/connections';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute(() => listMyConnections());
