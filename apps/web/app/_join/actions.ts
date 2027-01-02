'use server';

import { CheckJoinBody, JoinCompanyBody } from '@open-lms/contracts';
import { askToJoin, checkJoin } from '../_api/company-registration';

const invalid = (path: string) => ({
  ok: false as const,
  failure: {
    code: 'validation_failed' as const,
    paths: [`body.${path}`],
    status: 400,
    requestId: null,
  },
});

export async function sendJoinCode(value: unknown) {
  const body = JoinCompanyBody.safeParse(value);
  return body.success ? askToJoin(body.data) : invalid('email');
}

/** A right code is used up by this. */
export async function checkJoinCode(value: unknown) {
  const body = CheckJoinBody.safeParse(value);
  return body.success ? checkJoin(body.data) : invalid('code');
}
