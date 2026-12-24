import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectiveAdminMfa, readSignInSettings, writeSignInSettings } from '../sign-in-policy.js';
import { secondStepFor } from '../../invites/accounts.js';
it('uses the effective policy and role for invites', () => {
  expect(secondStepFor(['admin'], true)).toBe(true);
  expect(secondStepFor(['auditor'], false)).toBe(false);
  expect(secondStepFor(['learner'], true)).toBe(false);
});
const org = 'org-1';
const change = {
  password: true,
  emailCode: false,
  sso: false,
  google: false,
  adminMfa: false,
  version: 0,
};
const live = {
  ...change,
  available: { google: false, sso: false, emailCode: false },
  mfaRequired: false,
};

describe('sign-in policy bridge', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('REQUIRE_ADMIN_MFA', undefined);
    vi.stubEnv('LMS_SIGN_IN_ORG_ID', org);
    vi.stubEnv('LMS_SIGN_IN_CLIENT_ID', 'policy');
    vi.stubEnv('LMS_SIGN_IN_CLIENT_SECRET', 'mock-secret');
    vi.stubEnv('OIDC_ISSUER', 'https://sign-in.example.test/realms/test');
    vi.stubEnv('SIGN_IN_ACCOUNTS_URL', undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  function serve(settings: unknown = live, status = 200) {
    const send = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/token')) {
        return Response.json({ access_token: 'fake', expires_in: 0 });
      }
      return Response.json(settings, { status: init.method === 'PATCH' ? status : 200 });
    });
    vi.stubGlobal('fetch', send);
    return send;
  }
  it('preserves the production default until the first explicit policy', async () => {
    serve();
    expect(await effectiveAdminMfa(org)).toBe(true);
    serve({ ...live, version: 1 });
    expect(await effectiveAdminMfa(org)).toBe(false);
    expect(await effectiveAdminMfa('other')).toBe(true);
  });
  it('keeps an explicit opt-out until a saved policy or a server requirement overrides it', async () => {
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
    serve({ ...live, adminMfa: true });
    expect(await effectiveAdminMfa(org)).toBe(false);
    serve({ ...live, adminMfa: true, version: 1 });
    expect(await effectiveAdminMfa(org)).toBe(true);
  });
  it('rejects password removal while the administrator authenticator is required', async () => {
    serve({ ...live, available: { ...live.available, emailCode: true } });
    const unsafe = { ...change, password: false, emailCode: true, adminMfa: true };
    await expect(writeSignInSettings(org, unsafe)).rejects.toMatchObject({ status: 409 });
  });
  it('rejects code-only login without invite provisioning before writing', async () => {
    vi.stubEnv('LMS_EMAIL_CODE', 'true');
    vi.stubEnv('LMS_INVITE_EMAIL_CODE', 'false');
    const send = serve({ ...live, available: { ...live.available, emailCode: true } });
    const unsafe = { ...change, password: false, emailCode: true };
    await expect(writeSignInSettings(org, unsafe)).rejects.toMatchObject({ status: 409 });
    expect(send.mock.calls.some(([, init]) => init.method === 'PATCH')).toBe(false);
  });
  it('enforces both realm and installation floors', async () => {
    serve({ ...live, version: 1, mfaRequired: true });
    expect(await effectiveAdminMfa(org)).toBe(true);
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    serve();
    await expect(writeSignInSettings(org, change)).rejects.toMatchObject({ status: 409 });
  });
  it.each([400, 409, 503])(
    'maps Keycloak PATCH status %i without forwarding body',
    async (status) => {
      const send = serve(live, status);
      await expect(writeSignInSettings(org, change)).rejects.toMatchObject({ status });
      expect(send).toHaveBeenCalledWith(
        'https://sign-in.example.test/realms/test/lms-sign-in-settings',
        expect.objectContaining({
          method: 'PATCH',
          redirect: 'error',
          body: JSON.stringify(change),
        }),
      );
    },
  );
  it('fails closed on malformed or missing policy sources', async () => {
    serve({ ...live, key: 'unexpected' });
    await expect(readSignInSettings(org)).rejects.toMatchObject({ status: 503 });
    vi.stubEnv('LMS_SIGN_IN_CLIENT_SECRET', undefined);
    expect(await effectiveAdminMfa(org)).toBe(true);
  });
});
