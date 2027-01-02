import { MySurvey, type AnswerSurveyBody } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

const pathOf = (courseId: string): string => `/me/courses/${courseId}/survey`;

export const readSurvey = (courseId: string): Promise<ClientResult<MySurvey>> =>
  callLearnerApi({ method: 'GET', path: pathOf(courseId), shape: MySurvey });

/** It still arrives when the page is being left right after the press. */
export const sendSurvey = (
  courseId: string,
  body: AnswerSurveyBody,
): Promise<ClientResult<MySurvey>> =>
  callLearnerApi({
    method: 'POST',
    path: pathOf(courseId),
    body,
    shape: MySurvey,
    keepalive: true,
  });

/** It still arrives when the page is being left. */
export const skipSurvey = (courseId: string): Promise<ClientResult<MySurvey>> =>
  callLearnerApi({
    method: 'POST',
    path: `${pathOf(courseId)}/skip`,
    shape: MySurvey,
    keepalive: true,
  });
