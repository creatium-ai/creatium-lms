'use server';

import {
  CheckCompanySignUpBody,
  CheckCompanySignUpResponse,
  CompanyAddressSuggestion,
  CompanySignUpBody,
  CompanySignUpResponse,
  CompanySlug,
  ConfirmCompanySignUpBody,
  ConfirmCompanySignUpResponse,
} from '@open-lms/contracts';
import { askSignUp } from '../_api/company-sign-up';

const invalid = (path: PropertyKey | undefined) => ({
  ok: false as const,
  failure: {
    code: 'validation_failed' as const,
    paths: [`body.${String(path)}`],
    status: 400,
    requestId: null,
  },
});

export async function suggestAddress(value: unknown) {
  const slug = CompanySlug.safeParse(value);
  if (!slug.success) {
    return null;
  }
  const answer = await askSignUp(`/address?slug=${slug.data}`, CompanyAddressSuggestion);
  return answer.ok ? answer.data.slug : null;
}

/** Only company details go to this endpoint, even when sending a new code. */
export async function sendCode(value: unknown) {
  const body = CompanySignUpBody.safeParse(value);
  return body.success
    ? askSignUp('', CompanySignUpResponse, body.data)
    : invalid(body.error.issues[0]?.path[0]);
}

/** A right code is used up here. What comes back takes its place in the next step. */
export async function checkCode(value: unknown) {
  const body = CheckCompanySignUpBody.safeParse(value);
  return body.success
    ? askSignUp('/check', CheckCompanySignUpResponse, body.data)
    : invalid(body.error.issues[0]?.path[0]);
}

export async function confirmCompany(value: unknown) {
  const body = ConfirmCompanySignUpBody.safeParse(value);
  return body.success
    ? askSignUp('/confirm', ConfirmCompanySignUpResponse, body.data)
    : invalid(body.error.issues[0]?.path[0]);
}
