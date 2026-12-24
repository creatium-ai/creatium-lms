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
import { cookies } from 'next/headers';
import { z } from 'zod';
import { askSignUp } from '../_api/company-sign-up';
import { keepWanted } from '../_lms/wanted-lms';
import { problemOf } from './problems';
import { forgetProof, keepProof, proofIn } from './proof';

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

/**
 * A right code is used up here. What comes back takes its place in the next step. Someone with an
 * account signs in next, so the `company` they typed is kept until they are back.
 */
export async function checkCode(value: unknown, company: unknown) {
  const body = CheckCompanySignUpBody.safeParse(value);
  if (!body.success) {
    return invalid(body.error.issues[0]?.path[0]);
  }
  const answer = await askSignUp('/check', CheckCompanySignUpResponse, body.data);
  const wanted = CompanySignUpBody.safeParse(company);
  if (answer.ok && 'existing' in answer.data && wanted.success) {
    keepWanted(await cookies(), wanted.data);
  }
  if (answer.ok && 'proof' in answer.data) {
    keepProof(await cookies(), { id: body.data.id, proof: answer.data.proof });
  }
  return answer;
}

const Confirming = z.looseObject({ id: z.string(), proof: z.string().optional() });

/** After a reload the page has no proof any more, so the one kept for the same request is used. */
async function withKeptProof(value: unknown): Promise<unknown> {
  const asked = Confirming.safeParse(value).data;
  if (!asked || asked.proof !== undefined) {
    return value;
  }
  const kept = proofIn(await cookies());
  return kept?.id === asked.id ? { ...asked, proof: kept.proof } : value;
}

export async function confirmCompany(value: unknown) {
  const body = ConfirmCompanySignUpBody.safeParse(await withKeptProof(value));
  if (!body.success) {
    return invalid(body.error.issues[0]?.path[0]);
  }
  const answer = await askSignUp('/confirm', ConfirmCompanySignUpResponse, body.data);
  if (answer.ok || problemOf(answer.failure) === 'code') {
    // Used up, or too old to be used again.
    forgetProof(await cookies());
  }
  return answer;
}
