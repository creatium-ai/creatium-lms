// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../../auth/sign-in/route';
import { ATTEMPT_COOKIE, unpackAttempts } from '../attempt';
import { keptSignInWays } from '../kept-sign-in-ways';
import { endSession } from '../oidc';
import type { SignInWays } from '../sign-in-ways';

vi.mock('../kept-sign-in-ways', () => ({ keptSignInWays: vi.fn() }));
vi.mock('../oidc', async (original) => ({
  ...(await original<object>()),
  endSession: vi.fn(),
}));

const WEB = 'https://lms.example.test';
const KEYCLOAK = 'https://id.example.test/realms/lms/protocol/openid-connect/auth';
const PASS = ['YWRh', '1900000000', 'A'.repeat(22), 'B'.repeat(42) + 'A'].join('.');

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('LMS_WEB_URL', WEB);
  vi.stubEnv('OIDC_ISSUER', 'https://id.example.test/realms/lms');
  vi.mocked(endSession).mockReset().mockResolvedValue(true);
  vi.mocked(keptSignInWays).mockReset().mockResolvedValue({
    kind: 'known',
    password: true,
    providers: [],
    signInPass: true,
  });
});
afterEach(() => vi.unstubAllEnvs());

const send = (fields: Record<string, string>, site = 'same-origin', cookie = '') =>
  POST(
    new NextRequest(`${WEB}/auth/sign-in`, {
      method: 'POST',
      headers: { 'sec-fetch-site': site, cookie },
      body: new URLSearchParams(fields),
    }),
  );

const attemptCookie = (response: Response) =>
  new RegExp(`${ATTEMPT_COOKIE}=([^;]+)`).exec(response.headers.getSetCookie().join())?.[1];

/** The attempt in the cookie, as the way back from Keycloak will read it. */
const attemptIn = (response: Response) =>
  unpackAttempts(attemptCookie(response)).find((entry) => 'state' in entry);

it('hands a typed email to Keycloak in the body, never in an address', async () => {
  const response = await send({ email: ' ada@example.test ', returnTo: '/admin/people?a=1' });
  const page = await response.text();
  expect([response.status, response.headers.get('location')]).toEqual([200, null]);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(page).toContain(`<form method="post" action="${KEYCLOAK}">`);
  expect(page).toContain('name="login_hint" value="ada@example.test"');
  expect(page).not.toContain('name="lms_sign_in_pass"');
  expect(page).not.toContain('name="prompt"');
  expect(keptSignInWays).not.toHaveBeenCalled();
  const attempt = attemptIn(response);
  expect(attempt?.returnTo).toBe('/admin/people?a=1');
  expect(page).toContain(`name="state" value="${attempt?.state}"`);
  expect(page).toContain('name="code_challenge_method" value="S256"');
});

it('posts a sign-up pass to Keycloak without reusing an existing sign-in', async () => {
  const response = await send({ email: 'ada@example.test', returnTo: '/admin', signInPass: PASS });
  const page = await response.text();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  expect(response.headers.get('location')).toBeNull();
  expect(response.headers.getSetCookie().join()).not.toContain(PASS);
  expect(Buffer.from(attemptCookie(response) ?? '', 'base64url').toString()).not.toContain(PASS);
  expect(page).toContain(`<form method="post" action="${KEYCLOAK}">`);
  expect(page).toContain('name="login_hint" value="ada@example.test"');
  expect(page).toContain(`name="lms_sign_in_pass" value="${PASS}"`);
  expect(page).toContain('name="prompt" value="login"');
  const attempt = attemptIn(response);
  expect(attempt?.returnTo).toBe('/admin');
  expect(page).toContain(`name="state" value="${attempt?.state}"`);
  expect(page).toContain('name="code_challenge_method" value="S256"');
});

// Keycloak refuses a pass while anybody else is signed in with the browser.
describe('a pass sent from a browser that somebody is signed in with', () => {
  const SESSION = 'lms_access_token=one; lms_refresh_token=two';
  const cleared = (response: Response) =>
    response.headers.getSetCookie().some((line) => line.startsWith('lms_refresh_token=;'));

  it('ends that sign-in first, here and in Keycloak', async () => {
    const response = await send(
      { email: 'ada@example.test', signInPass: PASS },
      'same-origin',
      SESSION,
    );
    expect(vi.mocked(endSession).mock.calls.map(([, token]) => token)).toEqual(['two']);
    expect(cleared(response)).toBe(true);
    expect(await response.text()).toContain('name="lms_sign_in_pass"');
  });

  it('leaves it alone without a pass, and where Keycloak could not end it', async () => {
    const plain = await send({ email: 'ada@example.test' }, 'same-origin', SESSION);
    expect(endSession).not.toHaveBeenCalled();
    vi.mocked(endSession).mockResolvedValue(false);
    const kept = await send(
      { email: 'ada@example.test', signInPass: PASS },
      'same-origin',
      SESSION,
    );
    expect([cleared(plain), cleared(kept)]).toEqual([false, false]);
  });
});

it('never accepts a pass from a query string or sends it without an email', async () => {
  const query = new URLSearchParams({ email: 'ada@example.test', signInPass: PASS });
  for (const response of [
    GET(new NextRequest(`${WEB}/auth/sign-in?${query}`)),
    await send({ signInPass: PASS }),
  ]) {
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).not.toContain(PASS);
    expect(await response.text()).not.toContain(PASS);
  }
});

it('falls back to a plain email hint for a malformed pass', async () => {
  const page = await (await send({ email: 'ada@example.test', signInPass: 'invalid' })).text();
  expect(page).toContain('name="login_hint" value="ada@example.test"');
  expect(page).not.toContain('name="lms_sign_in_pass"');
  expect(page).not.toContain('name="prompt"');
  expect(keptSignInWays).not.toHaveBeenCalled();
});

it.each<SignInWays>([{ kind: 'unknown' }, { kind: 'known', password: true, providers: [] }])(
  'keeps the pass away from a server without advertised support (%s)',
  async (ways) => {
    vi.mocked(keptSignInWays).mockResolvedValue(ways);
    const response = await send({
      email: 'ada@example.test',
      signInPass: PASS,
      returnTo: '/admin',
    });
    const page = await response.text();
    expect(page).toContain('name="login_hint" value="ada@example.test"');
    expect(page).not.toContain(PASS);
    expect(page).not.toContain('name="prompt"');
    expect(attemptIn(response)?.returnTo).toBe('/admin');
  },
);

it('writes whatever was typed as text, not as part of the page', async () => {
  const page = await (await send({ email: `"><script>alert('x')</script>&` })).text();
  expect(page).not.toContain('<script>alert');
  expect(page).toContain('value="&#34;&#62;&#60;script&#62;');
});

it('goes on with a plain redirect when no email was typed', async () => {
  const response = await send({ email: '', returnTo: 'https://evil.example/' });
  expect(response.status).toBe(303);
  const address = new URL(response.headers.get('location') ?? '');
  expect(address.origin + address.pathname).toBe(KEYCLOAK);
  expect(address.searchParams.has('login_hint')).toBe(false);
  expect(attemptIn(response)?.returnTo).toBe('/');
});

it('takes the form from our own pages only', async () => {
  expect((await send({ email: 'ada@example.test' }, 'cross-site')).status).toBe(403);
});
