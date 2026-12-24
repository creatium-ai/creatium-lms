import { describe, expect, it } from 'vitest';
import { SignInSettings, UpdateSignInSettings } from '../sign-in-settings.js';

const initial = {
  password: true,
  emailCode: false,
  google: false,
  sso: false,
  adminMfa: false,
  version: 0,
};
describe('sign-in policy', () => {
  it.each(Array.from({ length: 16 }, (_, n) => n))('validates method selection %i', (mask) => {
    const input = {
      ...initial,
      password: !!(mask & 1),
      emailCode: !!(mask & 2),
      google: !!(mask & 4),
      sso: !!(mask & 8),
    };
    expect(UpdateSignInSettings.safeParse(input).success).toBe(mask !== 0);
  });
  it.each([
    { version: -1 },
    { version: 0.1 },
    { adminMfa: 'false' },
    { organisationId: 'x' },
    { available: {} },
    { editable: true },
    { mfaRequired: true },
  ])('rejects malformed or read-only input %j', (patch) => {
    expect(UpdateSignInSettings.safeParse({ ...initial, ...patch }).success).toBe(false);
  });
  it('keeps provider readiness separate from requested methods', () => {
    const settings = {
      ...initial,
      available: { google: true, emailCode: false, sso: false },
      editable: true,
      mfaRequired: false,
    };
    expect(SignInSettings.parse(settings)).toEqual(settings);
    expect(SignInSettings.safeParse({ ...settings, clientSecret: 'no' }).success).toBe(false);
  });
});
