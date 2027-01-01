import { NoticeChoices, type NoticeChoiceBody } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** Turns one email or alert on or off for the person. Answers with how all of them stand. */
export const saveNoticeChoice = (body: NoticeChoiceBody): Promise<ClientResult<NoticeChoices>> =>
  callLearnerApi({ method: 'POST', path: '/me/notice-choices', body, shape: NoticeChoices });
