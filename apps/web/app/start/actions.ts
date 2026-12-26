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
  GoogleCompanyBody,
} from '@open-lms/contracts';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { askSignUp } from '../_api/company-sign-up';
import { askGoogleCompany } from '../_api/google-sign-in';
import { forgetGoogleCompany, googleCompanyIn } from '../_lms/google-company';
import { keepWanted } from '../_lms/wanted-lms';
import { problemOf, type Problem } from './problems';
import { forgetProof, keepProof, proofOf } from './proof';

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
    keepProof(await cookies(), body.data.id, answer.data.proof);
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
  const proof = proofOf(await cookies(), asked.id);
  return proof ? { ...asked, proof } : value;
}

/** After these the person starts again from an earlier step, with a new code. */
const STARTS_AGAIN: readonly Problem[] = ['code', 'taken', 'name', 'slug', 'email'];

export async function confirmCompany(value: unknown) {
  const body = ConfirmCompanySignUpBody.safeParse(await withKeptProof(value));
  if (!body.success) {
    return invalid(body.error.issues[0]?.path[0]);
  }
  const answer = await askSignUp('/confirm', ConfirmCompanySignUpResponse, body.data);
  if (answer.ok || STARTS_AGAIN.includes(problemOf(answer.failure))) {
    forgetProof(await cookies(), body.data.id);
  }
  return answer;
}

/** Another email was asked for, so the proof of the one before is not needed any more. */
export async function forgetSignUpProof(id: unknown): Promise<void> {
  if (typeof id === 'string') {
    forgetProof(await cookies(), id);
  }
}

/** For someone Google has proved the address of. The ticket comes from the cookie, never the page. */
export async function makeGoogleCompany(value: unknown) {
  const jar = await cookies();
  const { ticket } = googleCompanyIn(jar) ?? {};
  const body = GoogleCompanyBody.safeParse({ ...Object(value), ticket });
  if (!body.success) {
    return invalid(body.error.issues[0]?.path[0]);
  }
  const answer = await askGoogleCompany(body.data);
  if (answer.ok) {
    forgetGoogleCompany(jar);
  }
  return answer;
}
