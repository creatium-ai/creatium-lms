import type { MyLmsList } from '@open-lms/contracts';
import type { ApiFailure } from '../../_api/call';

export const COPY = {
  back: 'Back',
  creating: 'Creating…',
  notAllowed: 'You cannot make another LMS',
  notAllowedBody: 'This site does not offer it for your account. Ask the person who runs it.',
  unreachable: 'Your LMSs could not be read. Try again in a minute.',
} as const;

export const PROBLEMS = {
  name: 'Enter a company name on one line.',
  slug: 'Use 3 to 40 lowercase letters, numbers and single hyphens.',
  reserved: 'This address can’t be used. Choose another one.',
  taken: 'This address is taken. Choose another one.',
  yours:
    'You already have an LMS at this address. Open it from My LMSs, or choose another address.',
  account_limit: 'You have made as many LMSs as this site allows. Ask the person who runs it.',
  full: 'This site cannot take more LMSs. Ask the person who runs it.',
  forbidden: 'You cannot make another LMS here. Ask the person who runs this site.',
  signed_out: 'You are signed out. Sign in again in another tab, then try once more.',
  company_changed: 'You opened another LMS in this browser. Reload this page.',
  unknown: 'No clear answer came back. Try again in a minute.',
  failed: 'It could not be created. Try again in a minute.',
} as const;
export type Problem = keyof typeof PROBLEMS;

const WHY_NOT = {
  not_admin: 'Only an admin of an LMS can make another one.',
  limit: PROBLEMS.account_limit,
} as const;

/** Why "New LMS" is not offered. The API leaves the reason out when it is not about the person. */
export const whyNotMade = ({ whyNot }: Pick<MyLmsList, 'whyNot'>): string =>
  whyNot ? WHY_NOT[whyNot] : COPY.notAllowedBody;

const FIELDS = ['name', 'slug'] as const;
const BY_CODE: Partial<Record<ApiFailure['code'], Problem>> = {
  forbidden: 'forbidden',
  unauthenticated: 'signed_out',
  company_changed: 'company_changed',
  // It may have been made all the same.
  unreachable: 'unknown',
  unexpected: 'unknown',
};

/** What to say when an LMS was not made. */
export function problemOf({ code, paths = [], lmsLimit }: ApiFailure): Problem {
  if (code === 'conflict') {
    if (paths.includes('body.slug')) {
      return 'taken';
    }
    return paths.includes('companies') ? (lmsLimit ?? 'account_limit') : 'failed';
  }
  if (code === 'validation_failed') {
    return (
      FIELDS.find((field) => paths.some((path) => path.startsWith(`body.${field}`))) ?? 'failed'
    );
  }
  return BY_CODE[code] ?? 'failed';
}
