import { keepMyTimeZone } from '../../../_api/my-time-zone';
import { learnerRoute } from '../../learner-route';

export const POST = learnerRoute(({ body }) => keepMyTimeZone(body), { body: true });
