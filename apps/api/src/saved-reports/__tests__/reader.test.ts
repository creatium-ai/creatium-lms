import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emailsFewer } from '../reader.js';

beforeEach(() => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const fewer = (roles: string[], emailCodeRoles: boolean | null) =>
  emailsFewer({ roles }, { emailCodeRoles });

it('says that the emails leave people out after a sign-in that shows more', () => {
  expect(fewer(['admin'], false)).toBe(true);
  expect(fewer(['it_admin', 'learner'], false)).toBe(true);
});

it.each([
  ['the emails count those roles already', ['admin'], true],
  ['there are no emails', ['admin'], null],
  ['this sign-in shows no more either', ['learner'], false],
  ['an auditor gets none', ['auditor'], false],
])('says nothing when %s', (_why, roles, emailCodeRoles) => {
  expect(fewer(roles, emailCodeRoles)).toBe(false);
});

it('says nothing where no code is asked for', () => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
  expect(fewer(['admin'], false)).toBe(false);
});
