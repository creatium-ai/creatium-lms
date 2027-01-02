import { type AnswerQuestionBody, AnswerQuestionResponse, MyQuestions } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

const pathOf = (attemptId: string): string => `/me/attempts/${attemptId}/question-tries`;

export const readQuestions = (attemptId: string): Promise<ClientResult<MyQuestions>> =>
  callLearnerApi({ method: 'GET', path: pathOf(attemptId), shape: MyQuestions });

/** Begins a try, or goes on with the one that runs. */
export const beginQuestions = (attemptId: string): Promise<ClientResult<MyQuestions>> =>
  callLearnerApi({ method: 'POST', path: pathOf(attemptId), shape: MyQuestions });

/** It still arrives when the page is being left right after the press. */
export const sendAnswer = (
  attemptId: string,
  tryId: string,
  body: AnswerQuestionBody,
): Promise<ClientResult<AnswerQuestionResponse>> =>
  callLearnerApi({
    method: 'POST',
    path: `${pathOf(attemptId)}/${tryId}/answers`,
    body,
    shape: AnswerQuestionResponse,
    keepalive: true,
  });
