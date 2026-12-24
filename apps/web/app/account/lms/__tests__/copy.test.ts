import { expect, it } from 'vitest';
import type { ApiFailure } from '../../../_api/call';
import { problemOf } from '../copy';

const failure = (code: ApiFailure['code'], paths?: string[]): ApiFailure => ({
  code,
  paths,
  status: 400,
  requestId: null,
});

it.each([
  [failure('conflict', ['body.slug']), 'taken'],
  [failure('conflict', ['companies']), 'account_limit'],
  [failure('conflict'), 'failed'],
  [failure('validation_failed', ['body.name']), 'name'],
  [failure('validation_failed', ['body.logo.data']), 'logo'],
  [failure('company_changed'), 'company_changed'],
  // It may be there all the same, so nobody is told to try again at once.
  [failure('unreachable'), 'unknown'],
  [failure('not_found'), 'failed'],
])('reads %o as %s', (given, problem) => {
  expect(problemOf(given)).toBe(problem);
});
