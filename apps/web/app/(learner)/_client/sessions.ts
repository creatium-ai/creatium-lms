import { MySessions } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

const pathOf = (attemptId: string): string => `/me/attempts/${attemptId}/sessions`;

export interface SessionChoice {
  /** Null gives up the date the learner had. */
  dateId: string | null;
  waitlist?: boolean;
  /** Gives up only this one of the dates the learner had. */
  leaves?: string;
}

export const readSessions = (attemptId: string): Promise<ClientResult<MySessions>> =>
  callLearnerApi({ method: 'GET', path: pathOf(attemptId), shape: MySessions });

export const chooseSession = (
  attemptId: string,
  body: SessionChoice,
): Promise<ClientResult<MySessions>> =>
  callLearnerApi({ method: 'PUT', path: pathOf(attemptId), body, shape: MySessions });
