import 'server-only';
import { Support, SupportRequestSaved, type SupportRequestBody } from '@open-lms/contracts';
import { callAdminApi, reasonOf, type ApiResult } from './admin-call';
import { callApi } from './call';

const PATH = '/admin/support';
// The API waits for the mail server before it answers.
const MAIL_TIMEOUT_MS = 30_000;
const TOO_MANY = 429;

/** Answers `not_found` where there is nobody to ask. */
export const loadSupport = (): Promise<ApiResult<Support>> =>
  callAdminApi({ path: PATH, shape: Support });

type AskAnswer = ApiResult<SupportRequestSaved> | { ok: false; kind: 'too_many' };

/** The API sends the reply to the signed-in person's own address. None comes from the form. */
export async function askSupport(body: SupportRequestBody): Promise<AskAnswer> {
  const answer = await callApi({
    path: `${PATH}/requests`,
    method: 'POST',
    body,
    shape: SupportRequestSaved,
    timeoutMs: MAIL_TIMEOUT_MS,
  });
  if (answer.ok) {
    return answer;
  }
  const { status, code } = answer.failure;
  return status === TOO_MANY && code === 'too_many_requests'
    ? { ok: false, kind: 'too_many' }
    : { ok: false, ...reasonOf(answer.failure, 'POST') };
}
