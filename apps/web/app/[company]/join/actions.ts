'use server';

import {
  CompanySignUpResponse,
  CompanySlug,
  ConfirmDomainJoinBody,
  DomainJoinBody,
  DomainJoinResponse,
} from '@open-lms/contracts';
import { askPublic, NOT_HERE } from '../../_api/ask-public';
import { companyAddresses } from '../../_api/company';

function pathFor(company: unknown): string | undefined {
  const slug = CompanySlug.safeParse(company);
  return companyAddresses() && slug.success ? `/companies/${slug.data}/join` : undefined;
}

const invalid = (field: string) => ({
  ok: false as const,
  failure: {
    code: 'validation_failed' as const,
    paths: [`body.${field}`],
    status: 400,
    requestId: null,
  },
});

export async function requestJoin(company: unknown, input: unknown) {
  const path = pathFor(company);
  if (!path) {
    return NOT_HERE;
  }
  const body = DomainJoinBody.safeParse(input);
  return body.success ? askPublic(path, CompanySignUpResponse, body.data) : invalid('email');
}

export async function confirmJoin(company: unknown, input: unknown) {
  const path = pathFor(company);
  if (!path) {
    return NOT_HERE;
  }
  const body = ConfirmDomainJoinBody.safeParse(input);
  return body.success
    ? askPublic(`${path}/confirm`, DomainJoinResponse, body.data)
    : invalid('code');
}
