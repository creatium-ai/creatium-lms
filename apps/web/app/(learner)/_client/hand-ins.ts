import { MyHandIns, type HandInWorkBody } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

const pathOf = (attemptId: string): string => `/me/attempts/${attemptId}/hand-ins`;

export const readHandIns = (attemptId: string): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({ method: 'GET', path: pathOf(attemptId), shape: MyHandIns });

export const sendHandIn = (
  attemptId: string,
  body: HandInWorkBody,
): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({ method: 'POST', path: pathOf(attemptId), body, shape: MyHandIns });
