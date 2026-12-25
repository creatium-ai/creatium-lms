import { CompanySlug } from '@open-lms/contracts';
import type { ApiFailure } from '../_api/call';
import { NOT_ACCEPTED, PASSWORD_PROBLEMS } from '../invite/_ui/copy';

export const ERROR = {
  name: 'Enter your company’s name.',
  slug: `Use ${CompanySlug.minLength} to ${CompanySlug.maxLength} lowercase letters, numbers and single hyphens.`,
  reserved: 'This address can’t be used. Choose another one.',
  taken: 'This address is taken. Choose another one.',
  email: 'Enter your work email. It has an @ in it.',
  code: 'This code is not right. Check the email and type it again, or send a new code.',
  old: 'That took too long. Press “Send a new code” and use that one.',
  google: 'That took too long. Continue with Google again.',
  short: PASSWORD_PROBLEMS.short,
  password: NOT_ACCEPTED,
  full: 'No more companies can sign up here right now.',
  wait: 'Too many tries. Wait a few minutes, then try again.',
  unavailable: 'It did not work this time. Please try again.',
};
export type Problem = keyof typeof ERROR;

/** The server says how long. Without that it is only a few minutes. */
export function waitFor(minutes?: number): string {
  if (minutes === undefined) {
    return ERROR.wait;
  }
  const [count, unit] = minutes < 120 ? [minutes, 'minute'] : [Math.ceil(minutes / 60), 'hour'];
  return `Too many tries. Wait ${count} ${unit}${count === 1 ? '' : 's'}, then try again.`;
}

/** A Google sign-in that is too old, the first wrong field, or else the code. */
function notValid(paths: ApiFailure['paths'] = []): Problem {
  const field = (['ticket', 'name', 'slug', 'email', 'password', 'code'] as const).find((key) =>
    paths.includes(`body.${key}`),
  );
  return field === 'ticket' ? 'google' : (field ?? 'code');
}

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
  return code === 'validation_failed' ? notValid(paths) : 'unavailable';
}
