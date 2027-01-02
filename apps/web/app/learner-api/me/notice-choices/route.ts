import { changeNoticeChoice } from '../../../_api/notice-choices';
import { learnerRoute } from '../../learner-route';

export const POST = learnerRoute(({ body }) => changeNoticeChoice(body), { body: true });
