import 'server-only';
import { NoticeChoiceBody, NoticeChoices } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const PATH = '/me/notice-choices';

/** The emails and alerts the signed-in person gets, and which of them they turned off. */
export const readNoticeChoices = (context?: ApiCallContext): Promise<ApiResult<NoticeChoices>> =>
  callApi({ method: 'GET', path: PATH, shape: NoticeChoices }, context);

/** Turns one of them on or off. What arrives is read as untrusted input. */
export async function changeNoticeChoice(
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<NoticeChoices>> {
  const body = NoticeChoiceBody.safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  return callApi({ method: 'PUT', path: PATH, body: body.data, shape: NoticeChoices }, context);
}
