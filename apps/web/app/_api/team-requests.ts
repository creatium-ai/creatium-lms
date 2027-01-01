import 'server-only';
import {
  AnswerTeamRequestBody,
  TeamRequestAnswered,
  TeamRequestParams,
  TeamRequests,
} from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const PATH = '/me/team-requests';

/** What the people who report to the signed-in person ask for. */
export const readTeamRequests = (context?: ApiCallContext): Promise<ApiResult<TeamRequests>> =>
  callApi({ method: 'GET', path: PATH, shape: TeamRequests }, context);

/** Approves or declines one of them. What arrives is read as untrusted input. */
export async function answerTeamRequest(
  requestId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<TeamRequestAnswered>> {
  const params = TeamRequestParams.safeParse({ requestId });
  const body = AnswerTeamRequestBody.safeParse(input);
  if (!params.success || !body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  const path = `${PATH}/${params.data.requestId}/answer`;
  return callApi({ method: 'POST', path, body: body.data, shape: TeamRequestAnswered }, context);
}
