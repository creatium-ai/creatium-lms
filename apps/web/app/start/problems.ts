import { CompanySlug } from '@open-lms/contracts';
import type { ApiFailure } from '../_api/call';
import { NOT_ACCEPTED } from '../invite/_ui/copy';

export const ERROR = {
  name: 'Enter a company name on one line.',
  slug: `Use ${CompanySlug.minLength}–${CompanySlug.maxLength} characters with lowercase letters, numbers and single hyphens. Choose an address the site does not use.`,
  taken: 'This address is taken. Choose another one.',
  email: 'Enter your work email.',
  code: 'This code is incorrect or has expired. Try again or send a new code.',
  password: NOT_ACCEPTED,
  full: 'This site cannot accept any more companies.',
  wait: 'Too many requests. Wait a moment and try again.',
  unavailable: 'We couldn’t complete that request. Please try again.',
};
export type Problem = keyof typeof ERROR;

export function problemOf({ code, paths }: ApiFailure): Problem {
  if (code === 'too_many_requests') {
    return 'wait';
  }
  if (code === 'conflict') {
    if (paths?.includes('body.slug')) {
      return 'taken';
    }
    return paths?.includes('companies') ? 'full' : 'unavailable';
  }
  if (code === 'validation_failed') {
    const field = (['name', 'slug', 'email', 'password', 'code'] as const).find((key) =>
      paths?.includes(`body.${key}`),
    );
    return field ?? 'code';
  }
  return 'unavailable';
}
