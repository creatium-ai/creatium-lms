import { describe, expect, it } from 'vitest';
import { accountsShareLms, moreLmsSettings, speaksForEvery } from '../settings.js';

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

it('shares accounts only where companies sign themselves up at addresses of their own', () => {
  const both = { COMPANY_SIGN_UP: 'true', COMPANY_ADDRESSES: 'true' };
  expect(accountsShareLms(both)).toBe(true);
  expect(accountsShareLms({ ...both, COMPANY_SIGN_UP: undefined })).toBe(false);
  expect(accountsShareLms({ ...both, COMPANY_ADDRESSES: 'false' })).toBe(false);
});

it('lets only the person, or a service the operator names, speak for every LMS', () => {
  expect(speaksForEvery({}, undefined)).toBe(true);
  expect(speaksForEvery({}, 'google')).toBe(true);
  expect(speaksForEvery({}, 'a-school')).toBe(false);
  expect(speaksForEvery({ COMPANY_SIGN_UP_PROVIDERS: 'one, two' }, 'two')).toBe(true);
  expect(speaksForEvery({ COMPANY_SIGN_UP_PROVIDERS: '' }, 'google')).toBe(false);
});
