import { markOpened } from '../../../../_api/notifications';
import { learnerRoute } from '../../../learner-route';

export const POST = learnerRoute(({ body }) => markOpened(body), { body: true });
