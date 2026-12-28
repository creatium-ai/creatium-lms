import { changeCoachMemory, deleteCoachMemory } from '../../../_api/coach-memory';
import { learnerRoute } from '../../learner-route';

export const POST = learnerRoute(({ body }) => changeCoachMemory(body), { body: true });
export const DELETE = learnerRoute(() => deleteCoachMemory());
