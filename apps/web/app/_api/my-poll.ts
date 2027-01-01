import 'server-only';
import { AnswerPollBody, AnswerPollResponse, AttemptParams } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const refused = <T>(code: 'not_found' | 'validation_failed', status: number): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId: null },
});

/** The answer of the signed-in person to a poll they opened. What arrives is untrusted input. */
export async function answerPoll(
  attemptId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<AnswerPollResponse>> {
  const params = AttemptParams.safeParse({ attemptId });
  if (!params.success) {
    return refused('not_found', 404);
  }
  const body = AnswerPollBody.safeParse(input);
  if (!body.success) {
    return refused('validation_failed', 400);
  }
  const path = `/me/attempts/${params.data.attemptId}/poll`;
  return callApi({ method: 'POST', path, body: body.data, shape: AnswerPollResponse }, context);
}
