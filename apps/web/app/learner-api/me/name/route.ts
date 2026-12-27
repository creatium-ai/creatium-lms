import { changeMyName, readMyName } from '../../../_api/my-name';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute(() => readMyName());

export const POST = learnerRoute(({ body }) => changeMyName(body), { body: true });
