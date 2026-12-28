import { expect, it } from 'vitest';
import type { ApiFailure } from '../../../_api/call';
import { problemOf, whyNotMade } from '../copy';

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
  [failure('validation_failed', ['body.look']), 'failed'],
  [failure('company_changed'), 'company_changed'],
  // It may be there all the same, so nobody is told to try again at once.
  [failure('unreachable'), 'unknown'],
  [failure('not_found'), 'failed'],
])('reads %o as %s', (given, problem) => {
  expect(problemOf(given)).toBe(problem);
});

it.each([
  ['not_admin', /^Only an admin/],
  ['limit', /made as many LMSs as this site allows/],
  [undefined, /^This site does not offer it/],
] as const)('says why no LMS can be made: %s', (whyNot, words) => {
  expect(whyNotMade({ whyNot })).toMatch(words);
});
