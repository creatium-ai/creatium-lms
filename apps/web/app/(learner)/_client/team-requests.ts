import { TeamRequestAnswered, type AnswerTeamRequestBody } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** Approves or declines what somebody who reports to the person asked for. */
export const sendTeamAnswer = (
  requestId: string,
  body: AnswerTeamRequestBody,
): Promise<ClientResult<TeamRequestAnswered>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/team-requests/${requestId}/answer`,
    body,
    shape: TeamRequestAnswered,
  });
