import { changeMyLanguage, readMyLanguage } from '../../../_api/my-language';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute(() => readMyLanguage());

export const POST = learnerRoute(({ body }) => changeMyLanguage(body), { body: true });
