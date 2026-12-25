import { pickActiveCourse } from '../../../_api/active-course';
import { learnerRoute } from '../../learner-route';

export const POST = learnerRoute(({ body }) => pickActiveCourse(body), { body: true });
