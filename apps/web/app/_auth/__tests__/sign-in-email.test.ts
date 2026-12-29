// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN_LMS_COOKIE } from '../../_lms/open-cookie';
import { GET, POST } from '../../auth/sign-in/route';
import { ATTEMPT_COOKIE, unpackAttempts } from '../attempt';
import { keptSignInWays } from '../kept-sign-in-ways';
import type { SignInWays } from '../sign-in-ways';
import { REFRESH_TOKEN_COOKIE } from '../token-cookies';

vi.mock('../kept-sign-in-ways', () => ({ keptSignInWays: vi.fn() }));

const WEB = 'https://lms.example.test';
const KEYCLOAK = 'https://id.example.test/realms/lms/protocol/openid-connect/auth';
const PASS = ['YWRh', '1900000000', 'A'.repeat(22), 'B'.repeat(42) + 'A'].join('.');

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('LMS_WEB_URL', WEB);
  vi.stubEnv('OIDC_ISSUER', 'https://id.example.test/realms/lms');
  vi.mocked(keptSignInWays).mockReset().mockResolvedValue({
    kind: 'known',
    password: true,
    providers: [],
    signInPass: true,
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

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

it.each([
  ['with the email that was typed', 'ada@example.test'],
  ['without an email', ''],
])('asks Keycloak for its password page %s', async (_, email) => {
  const response = await send({ email, returnTo: '/admin', usePassword: '1' });
  const page = await response.text();
  expect(page).toContain('name="lms_use_password" value="1"');
  expect(page.includes('name="login_hint"')).toBe(email !== '');
  expect(page).not.toContain('name="prompt"');
  expect(attemptIn(response)?.returnTo).toBe('/admin');
});

describe('in a browser where somebody is signed in', () => {
  const SIGNED_IN = `${REFRESH_TOKEN_COOKIE}=old-session; ${OPEN_LMS_COOKIE}=old-lms`;
  const form = { email: 'ada@example.test', returnTo: '/admin' };
  const keycloak = vi.fn<typeof fetch>();
  const gone = (response: Response) =>
    response.headers
      .getSetCookie()
      .filter((line) => /=;.*Max-Age=0/i.test(line))
      .join();

  beforeEach(() => {
    keycloak.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', keycloak);
  });

  it('signs them out before a sign-up pass goes to Keycloak', async () => {
    const response = await send({ ...form, signInPass: PASS }, 'same-origin', SIGNED_IN);
    expect(keycloak).toHaveBeenCalledOnce();
    const [address, asked] = keycloak.mock.calls[0] ?? [];
    expect(String(address)).toMatch(/\/protocol\/openid-connect\/logout$/);
    expect(String(asked?.body)).toContain('refresh_token=old-session');
    expect(gone(response)).toContain(`${REFRESH_TOKEN_COOKIE}=`);
    expect(gone(response)).toContain(`${OPEN_LMS_COOKIE}=`);
    expect(attemptIn(response)?.returnTo).toBe('/admin');
    expect(await response.text()).toContain(`name="lms_sign_in_pass" value="${PASS}"`);
  });

  it.each([
    ['without a pass', form],
    ['with a malformed pass', { ...form, signInPass: 'invalid' }],
  ])('leaves them signed in %s', async (_, fields) => {
    const response = await send(fields, 'same-origin', SIGNED_IN);
    expect(keycloak).not.toHaveBeenCalled();
    expect(gone(response)).toBe('');
  });

  it('leaves them signed in when another site sends the form', async () => {
    const response = await send({ ...form, signInPass: PASS }, 'cross-site', SIGNED_IN);
    expect(response.status).toBe(403);
    expect(keycloak).not.toHaveBeenCalled();
  });

  it('goes on when Keycloak cannot end their session', async () => {
    keycloak.mockRejectedValue(new Error('down'));
    const response = await send({ ...form, signInPass: PASS }, 'same-origin', SIGNED_IN);
    expect(response.status).toBe(200);
    expect(gone(response)).toBe('');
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

describe('a sign-in that started on a company page', () => {
  const COMPANY = 'lms_company=north-1';
  const start = (returnTo: string) =>
    GET(new NextRequest(`${WEB}/auth/sign-in?${new URLSearchParams({ returnTo })}`));

  it.each(['/north-1', '/north-1?setup=1', '/north-1/courses/7'])(
    'names the company in the address of the next page, from %s',
    async (returnTo) => {
      vi.stubEnv('COMPANY_ADDRESSES', 'true');
      const typed = await (await send({ email: 'ada@example.test', returnTo })).text();
      expect(typed).toContain(`<form method="post" action="${KEYCLOAK}?${COMPANY}">`);
      expect(start(returnTo).headers.get('location')).toContain(`&${COMPANY}`);
    },
  );

  it('names the company of an invite, whose page to land on says none', async () => {
    const form = { email: 'ada@example.test', returnTo: '/invite/abc/join' };
    const actionFor = async (company: string) =>
      /action="([^"]*)"/.exec(await (await send({ ...form, company })).text())?.[1];
    expect(await actionFor('north-1')).toBe(KEYCLOAK);
    vi.stubEnv('COMPANY_ADDRESSES', 'true');
    expect(await actionFor('north-1')).toBe(`${KEYCLOAK}?${COMPANY}`);
    for (const wrong of ['', 'North_1', '//evil.example', 'admin']) {
      expect(await actionFor(wrong)).toBe(KEYCLOAK);
    }
  });

  it.each([
    ['the admin area', '/admin/people', 'true'],
    ['the home page', '/', 'true'],
    ['something that is no company address', '/North_1', 'true'],
    ['an install without company addresses', '/north-1', undefined],
  ])('names none for %s', async (_, returnTo, addresses) => {
    vi.stubEnv('COMPANY_ADDRESSES', addresses);
    const typed = await (await send({ email: 'ada@example.test', returnTo })).text();
    expect(typed).toContain(`<form method="post" action="${KEYCLOAK}">`);
    expect(start(returnTo).headers.get('location')).not.toContain('lms_company');
  });
});
