import 'server-only';
import { MyLanguage, MyLanguageBody, type CompanyLanguageBody } from '@open-lms/contracts';
import { cache } from 'react';
import { callAdminApi, type ApiResult as AdminResult } from './admin-call';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const PATH = '/me/language';

export const readMyLanguage = (context?: ApiCallContext): Promise<ApiResult<MyLanguage>> =>
  callApi({ method: 'GET', path: PATH, shape: MyLanguage }, context);

/** Once for a whole page: its frame, its title and its texts all need it. */
export const loadMyLanguage = cache(() => readMyLanguage());

/** Changes the signed-in person's own language. What arrives is read as untrusted input. */
export async function changeMyLanguage(
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MyLanguage>> {
  const body = MyLanguageBody.safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  return callApi({ method: 'PUT', path: PATH, body: body.data, shape: MyLanguage }, context);
}

/** The language of everyone in the company who has not chosen one. */
export const changeCompanyLanguage = (
  body: CompanyLanguageBody,
): Promise<AdminResult<MyLanguage>> =>
  callAdminApi({ method: 'PUT', path: '/admin/language', body, shape: MyLanguage });
