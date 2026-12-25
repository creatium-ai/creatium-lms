import 'server-only';
import { CompanySignUpStatus } from '@open-lms/contracts';
import { headers } from 'next/headers';
import { cache } from 'react';
import type { ZodType } from 'zod';
import { apiBaseUrl } from '../_auth/session';
import { readAnswer, type ApiResult } from './call';
import { companySignUp } from './company';
import { peerAddress } from './peer-address';

const TIMEOUT_MS = 30_000;

const requestHeaders = async (): Promise<Record<string, string>> => ({
  accept: 'application/json',
  'content-type': 'application/json',
  ...peerAddress(await headers()),
});

/** Public calls carry no session. Neither a redirect nor a log may receive a code or password. */
export async function askSignUp<T>(
  suffix: '' | `/address?slug=${string}` | '/check' | '/confirm',
  shape: ZodType<T>,
  body?: unknown,
): Promise<ApiResult<T>> {
  if (!companySignUp()) {
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } };
  }
  const base = apiBaseUrl();
  if (base === null) {
    return { ok: false, failure: { code: 'unexpected', status: 0, requestId: null } };
  }
  try {
    const response = await fetch(`${base}/company-sign-up${suffix}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: await requestHeaders(),
      body: JSON.stringify(body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await readAnswer(response, shape);
  } catch {
    return { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } };
  }
}

// The page and its tab title share one availability check for this request.
export const signUpStatus = cache(() => askSignUp('', CompanySignUpStatus));
