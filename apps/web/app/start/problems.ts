import { CompanySlug } from '@open-lms/contracts';
import type { ApiFailure } from '../_api/call';
import { NOT_ACCEPTED, PASSWORD_PROBLEMS } from '../invite/_ui/copy';

export const ERROR = {
  name: 'Enter your company’s name.',
  slug: `Use ${CompanySlug.minLength} to ${CompanySlug.maxLength} small letters, numbers or single hyphens.`,
  taken: 'This address is taken. Choose another one.',
  email: 'Enter your work email. It has an @ in it.',
  code: 'This code is not right. Check the email and type it again, or send a new code.',
  old: 'That took too long. Press “Send a new email” and use the new code.',
  short: PASSWORD_PROBLEMS.short,
  password: NOT_ACCEPTED,
  full: 'No more companies can sign up here right now.',
  wait: 'Too many tries. Wait a minute, then try again.',
  unavailable: 'It did not work this time. Please try again.',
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
