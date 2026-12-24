import type { ApiFailure } from '../../_api/call';

export const COPY = {
  back: 'Back',
  name: 'Company name',
  namePlaceholder: 'Example Health',
  address: 'Address',
  addressPlaceholder: 'example-health',
  logo: 'Logo',
  choose: 'Choose',
  change: 'Change',
  remove: 'Remove',
  color: 'Main color',
  create: 'Create LMS',
  creating: 'Creating…',
  notAllowed: 'You cannot make another LMS',
  notAllowedBody: 'You may have as many as this site allows. Ask the person who runs it.',
  unreachable: 'Your LMSs could not be read. Try again in a minute.',
} as const;

export const PROBLEMS = {
  name: 'Enter a company name on one line.',
  slug: 'Use 3 to 40 lowercase letters, numbers and single hyphens.',
  taken: 'This address is taken. Choose another one.',
  logo: 'This file could not be used. Choose an SVG, PNG, JPG or WebP picture.',
  account_limit: 'You have made as many LMSs as this site allows. Ask the person who runs it.',
  full: 'This site cannot take more LMSs. Ask the person who runs it.',
  forbidden: 'You cannot make another LMS here. Ask the person who runs this site.',
  signed_out: 'You are signed out. Sign in again in another tab, then try once more.',
  company_changed: 'You opened another LMS in this browser. Reload this page.',
  unknown: 'No clear answer came back. Look at My LMSs before you try again.',
  failed: 'It could not be created. Try again in a minute.',
} as const;
export type Problem = keyof typeof PROBLEMS;

const FIELDS = ['name', 'slug', 'logo'] as const;
const BY_CODE: Partial<Record<ApiFailure['code'], Problem>> = {
  forbidden: 'forbidden',
  unauthenticated: 'signed_out',
  company_changed: 'company_changed',
  company_storage_limit: 'logo',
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
