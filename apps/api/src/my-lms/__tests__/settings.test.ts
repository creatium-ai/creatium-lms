import { describe, expect, it } from 'vitest';
import { accountsShareLms, moreLmsSettings } from '../settings.js';

describe('who may make another LMS', () => {
  it('is an admin of one they have, ten times, unless the operator says otherwise', () => {
    expect(moreLmsSettings({})).toEqual({ who: 'admins', maxPerAccount: 10 });
    expect(
      moreLmsSettings({ COMPANY_SIGN_UP_MORE: 'anyone', COMPANY_SIGN_UP_MAX_PER_ACCOUNT: '25' }),
    ).toEqual({ who: 'anyone', maxPerAccount: 25 });
    expect(moreLmsSettings({ COMPANY_SIGN_UP_MORE: 'off' }).who).toBe('off');
  });

  it.each([
    ['COMPANY_SIGN_UP_MORE', 'everyone'],
    ['COMPANY_SIGN_UP_MAX_PER_ACCOUNT', '0'],
    ['COMPANY_SIGN_UP_MAX_PER_ACCOUNT', 'many'],
  ])('names %s when it cannot be used', (name, value) => {
    expect(() => moreLmsSettings({ [name]: value })).toThrow(name);
  });
});

it('shares accounts only once the operator turned it on, where companies sign themselves up', () => {
  const up = { COMPANY_SIGN_UP: 'true', COMPANY_ADDRESSES: 'true' };
  const both = { ...up, COMPANY_SHARED_ACCOUNTS: 'true' };
  expect(accountsShareLms(both)).toBe(true);
  expect(accountsShareLms(up)).toBe(false);
  expect(accountsShareLms({ ...up, COMPANY_SHARED_ACCOUNTS: '1' })).toBe(false);
  expect(accountsShareLms({ ...both, COMPANY_SIGN_UP: undefined })).toBe(false);
  expect(accountsShareLms({ ...both, COMPANY_ADDRESSES: 'false' })).toBe(false);
});
