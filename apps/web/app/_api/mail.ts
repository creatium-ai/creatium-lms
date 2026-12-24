import 'server-only';
import { MailSettings, MailTestResult, type MailSettingsBody } from '@open-lms/contracts';
import { cache } from 'react';
import { callAdminApi, reasonOf, type ApiResult } from './admin-call';
import { callApi } from './call';

const PATH = '/admin/mail';
const shape = MailSettings;
// An optional tab should not hold up the rest of the admin area.
const READ_TIMEOUT_MS = 1500;
const MAIL_TIMEOUT_MS = 30_000;
const TOO_MANY = 429;

/** Only the shell, the title and the page of this request share an answer. */
export const loadMailSettings = cache(async (): Promise<ApiResult<MailSettings>> => {
  try {
    return await callAdminApi({ path: PATH, shape, timeoutMs: READ_TIMEOUT_MS });
  } catch {
    return { ok: false, kind: 'unavailable', reason: 'network' };
  }
});

export const saveMailSettings = (body: MailSettingsBody): Promise<ApiResult<MailSettings>> =>
  callAdminApi({ path: PATH, method: 'PUT', body, shape });

export const removeMailSettings = (): Promise<ApiResult<MailSettings>> =>
  callAdminApi({ path: PATH, method: 'DELETE', shape });

type TestAnswer = ApiResult<MailTestResult> | { ok: false; kind: 'too_many' };

/** The API chooses the signed-in person's address. No recipient comes from the form. */
export async function sendTestMail(body: MailSettingsBody): Promise<TestAnswer> {
  const answer = await callApi({
    path: `${PATH}/test`,
    method: 'POST',
    body,
    shape: MailTestResult,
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
