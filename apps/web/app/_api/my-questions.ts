import 'server-only';
import {
  AnswerQuestionBody,
  AnswerQuestionResponse,
  AttemptParams,
  MyQuestions,
  QuestionTryParams,
} from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const refused = <T>(code: 'not_found' | 'validation_failed', status: number): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId: null },
});

/** Null for anything but an id, which never gets into the address of a call. */
function pathOf(attemptId: string): string | null {
  const params = AttemptParams.safeParse({ attemptId });
  return params.success ? `/me/attempts/${params.data.attemptId}/question-tries` : null;
}

/** How far the signed-in person is with the questions of one lesson. */
export async function readMyQuestions(
  attemptId: string,
  context?: ApiCallContext,
): Promise<ApiResult<MyQuestions>> {
  const path = pathOf(attemptId);
  return path === null
    ? refused('not_found', 404)
    : callApi({ method: 'GET', path, shape: MyQuestions }, context);
}

/** Begins a try, or goes on with the one that runs. */
export async function beginMyTry(
  attemptId: string,
  context?: ApiCallContext,
): Promise<ApiResult<MyQuestions>> {
  const path = pathOf(attemptId);
  return path === null
    ? refused('not_found', 404)
    : callApi({ method: 'POST', path, shape: MyQuestions }, context);
}

/** Answers the question that is next. What arrives is read as untrusted input. */
export async function answerMyQuestion(
  ids: { attemptId: string; tryId: string },
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<AnswerQuestionResponse>> {
  const params = QuestionTryParams.safeParse(ids);
  const body = AnswerQuestionBody.safeParse(input);
  if (!params.success) {
    return refused('not_found', 404);
  }
  if (!body.success) {
    return refused('validation_failed', 400);
  }
  const path = `/me/attempts/${params.data.attemptId}/question-tries/${params.data.tryId}/answers`;
  return callApi({ method: 'POST', path, body: body.data, shape: AnswerQuestionResponse }, context);
}
