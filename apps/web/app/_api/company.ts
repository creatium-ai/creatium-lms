import 'server-only';
import { BRAND_PICTURES, BrandPicture, CompanySignIn, CompanySlug } from '@open-lms/contracts';
import { cache } from 'react';
import type { ZodType } from 'zod';
import { apiBaseUrl } from '../_auth/session';
import { readAnswer, type ApiResult } from './call';

const TIMEOUT_MS = 8000;

/** Off unless the install turns it on: then these addresses are like any other unknown one. */
export const companyAddresses = (): boolean => process.env.COMPANY_ADDRESSES === 'true';

/** Whether companies may sign up by themselves. Each has its own address then. */
export const companySignUp = (): boolean =>
  companyAddresses() && process.env.COMPANY_SIGN_UP === 'true';

/** The pictures of a company's sign-in page. */
export type CompanyPicture = 'logo' | 'icon' | 'signIn';

/** The sign-in page and its pictures are public. Neither call carries the visitor's session. */
async function read<T>(company: string, suffix: string, shape: ZodType<T>): Promise<ApiResult<T>> {
  if (!companyAddresses() || !CompanySlug.safeParse(company).success) {
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } };
  }
  const base = apiBaseUrl();
  if (base === null) {
    return { ok: false, failure: { code: 'unexpected', status: 0, requestId: null } };
  }
  try {
    const response = await fetch(`${base}/companies/${encodeURIComponent(company)}${suffix}`, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await readAnswer(response, shape);
  } catch {
    return { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } };
  }
}

// The tab title and the page share one lookup for this request.
export const readCompany = cache((company: string) => read(company, '', CompanySignIn));
export const readCompanyPicture = (company: string, kind: CompanyPicture) =>
  read(company, `/${BRAND_PICTURES[kind]}`, BrandPicture);
