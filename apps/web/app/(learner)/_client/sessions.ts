import { MySessions, RoomAddress } from '@open-lms/contracts';
import type { RoomAnswer } from '../../_ui/meeting-room';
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

const SHUT: readonly string[] = [
  'conflict',
  'not_found',
  'not_enrolled',
  'access_ended',
  'opens_after',
];

/** The address of the meeting room of a date the learner has a place on. */
export async function joinRoom(attemptId: string, dateId: string): Promise<RoomAnswer> {
  const path = `${pathOf(attemptId)}/${dateId}/join`;
  const answer = await callLearnerApi({ method: 'POST', path, shape: RoomAddress });
  return answer.ok
    ? { url: answer.data.url }
    : { trouble: SHUT.includes(answer.failure.code) ? 'closed' : 'failed' };
}
