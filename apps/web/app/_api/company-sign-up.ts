import 'server-only';
import { CompanySignUpStatus } from '@open-lms/contracts';
import { cache } from 'react';
import type { ZodType } from 'zod';
import { askPublic, NOT_HERE } from './ask-public';
import type { ApiResult } from './call';
import { companySignUp } from './company';

export async function askSignUp<T>(
  suffix: '' | `/address?slug=${string}` | '/check' | '/confirm',
  shape: ZodType<T>,
  body?: unknown,
): Promise<ApiResult<T>> {
  return companySignUp() ? askPublic(`/company-sign-up${suffix}`, shape, body) : NOT_HERE;
}

// The page and its tab title share one availability check for this request.
export const signUpStatus = cache(() => askSignUp('', CompanySignUpStatus));
