// @vitest-environment node
import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askGoogle } from '../../../_api/google-sign-in';
import { keptGoogle } from '../../../_auth/google';
import type * as Google from '../../../_auth/google';
import { keptSignInWays } from '../../../_auth/kept-sign-in-ways';
import { googleCompanyIn } from '../../../_lms/google-company';
import { GET } from '../callback/route';
import { POST } from '../route';

vi.mock('../../../_auth/kept-sign-in-ways', () => ({ keptSignInWays: vi.fn() }));
vi.mock('../../../_api/google-sign-in', () => ({ askGoogle: vi.fn() }));
vi.mock('../../../_auth/google', async (original) => ({
  ...(await original<typeof Google>()),
  keptGoogle: vi.fn(),
}));

const WEB = 'https://lms.example.test';
const EMAIL = 'kim@example.com';
const PASS = ['YWRh', '1900000000', 'A'.repeat(22), 'B'.repeat(42) + 'A'].join('.');
const TICKET = `eyJh.${'A'.repeat(43)}`;
const STATUS = { clientId: 'fake-client', authorizeUrl: 'https://google.example.test/authorize' };

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('LMS_WEB_URL', WEB);
  vi.stubEnv('OIDC_ISSUER', 'https://id.example.test/realms/lms');
  vi.mocked(keptGoogle).mockReset().mockResolvedValue(STATUS);
  vi.mocked(askGoogle).mockReset();
  vi.mocked(keptSignInWays).mockResolvedValue({
    kind: 'known',
    password: true,
    providers: [],
    signInPass: true,
  });
});
afterEach(() => vi.unstubAllEnvs());

const press = (fields: Record<string, string>, { site = 'same-origin', cookie = '' } = {}) =>
  POST(
    new NextRequest(`${WEB}/auth/google`, {
      method: 'POST',
      headers: { 'sec-fetch-site': site, cookie },
      body: new URLSearchParams(fields),
    }),
  );

/** One cookie of an answer, as the browser sends it back. */
const cookieOf = (response: Response, name = 'lms_google') =>
  response.headers
    .getSetCookie()
    .find((line) => line.startsWith(`${name}=`))
    ?.split(';')[0] ?? '';
const jar = (pair: string) => ({
  get: () => ({ value: pair.slice(pair.indexOf('=') + 1) }),
});
const location = (response: Response) => response.headers.get('location');
const stateOf = (response: Response) =>
  new URL(location(response) ?? '').searchParams.get('state') ?? '';

const back = (query: Record<string, string> | string, cookie: string) =>
  GET(
    new NextRequest(`${WEB}/auth/google/callback?${new URLSearchParams(query)}`, {
      headers: { cookie },
    }),
  );

async function there(fields: Record<string, string>) {
  const response = await press(fields);
  return { state: stateOf(response), cookie: cookieOf(response) };
}

describe('the button', () => {
  it('goes to Google with a state, a nonce and a challenge, and keeps their secrets', async () => {
    const response = await press({ returnTo: '/admin/people?a=1', from: '/admin/people' });
    const url = new URL(location(response) ?? '');
    const query = Object.fromEntries(url.searchParams);
    expect(url.origin + url.pathname).toBe(STATUS.authorizeUrl);
    expect(query).toMatchObject({
      client_id: 'fake-client',
      redirect_uri: `${WEB}/auth/google/callback`,
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge_method: 'S256',
    });
    const text = Buffer.from(cookieOf(response).split('=')[1] ?? '', 'base64url').toString();
    const [kept] = JSON.parse(text) as Record<string, string>[];
    expect(kept).toMatchObject({ state: query.state, nonce: query.nonce });
    const challenge = createHash('sha256')
      .update(kept?.verifier ?? '')
      .digest('base64url');
    expect(query.code_challenge).toBe(challenge);
    expect(url.href).not.toContain(kept?.verifier);
    expect(response.headers.getSetCookie().join()).toMatch(
      /lms_google=[^;]+; Path=\/auth\/google; .*Secure; HttpOnly; SameSite=lax/i,
    );
  });

  it('does nothing for a form on another site', async () => {
    const response = await press({ returnTo: '/' }, { site: 'cross-site' });
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('says so while Google is not there', async () => {
    vi.mocked(keptGoogle).mockResolvedValue(null);
    const response = await press({ returnTo: '/admin', from: '/sign-in' });
    expect(location(response)).toBe('/auth/google/problem?reason=unavailable&from=%2Fsign-in');
  });

  it('remembers the yes to an invite', async () => {
    const response = await press({ returnTo: '/invite/abc/join', invite: 'abc' });
    expect(cookieOf(response, 'lms_invite')).toBe('lms_invite=abc');
  });
});

describe('the way back from Google', () => {
  it('signs in with the pass, in a body, and comes to the page that was wanted', async () => {
    const { state, cookie } = await there({ returnTo: '/admin/people' });
    vi.mocked(askGoogle).mockResolvedValue({
      ok: true,
      data: { kind: 'sign_in', email: EMAIL, signInPass: PASS },
    });
    const response = await back({ state, code: 'one-time' }, cookie);
    const page = await response.text();
    expect(page).toContain(`name="lms_sign_in_pass" value="${PASS}"`);
    expect(page).toContain(`name="login_hint" value="${EMAIL}"`);
    expect(location(response)).toBeNull();
    const sent = vi.mocked(askGoogle).mock.calls[0]?.[0];
    expect(sent).toEqual({
      code: 'one-time',
      verifier: expect.stringMatching(/^[\w-]{43}$/),
      nonce: expect.stringMatching(/^[\w-]{43}$/),
    });
    const attempt = Buffer.from(cookieOf(response, 'lms_sign_in').split('=')[1] ?? '', 'base64url');
    expect(attempt.toString()).toContain('"returnTo":"/admin/people"');
    // Used up.
    expect(cookieOf(response)).toBe('lms_google=');
  });

  it('goes on to the usual sign-in with the email where a code is still needed', async () => {
    const { state, cookie } = await there({ returnTo: '/' });
    vi.mocked(askGoogle).mockResolvedValue({ ok: true, data: { kind: 'code', email: EMAIL } });
    const page = await (await back({ state, code: 'one-time' }, cookie)).text();
    expect(page).toContain(`name="login_hint" value="${EMAIL}"`);
    expect(page).not.toContain('lms_sign_in_pass');
  });

  it('asks for the company next, and keeps the ticket away from the page', async () => {
    const { state, cookie } = await there({ returnTo: '/', signUp: '1', company: 'River Mill' });
    vi.mocked(askGoogle).mockResolvedValue({
      ok: true,
      data: { kind: 'company', email: EMAIL, ticket: TICKET },
    });
    const response = await back({ state, code: 'one-time' }, cookie);
    expect(vi.mocked(askGoogle).mock.calls[0]?.[0]).toMatchObject({ signUp: true });
    expect(location(response)).toBe('/sign-up?google=1');
    const kept = cookieOf(response, 'lms_google_company');
    expect(googleCompanyIn(jar(kept))).toEqual({
      email: EMAIL,
      ticket: TICKET,
      name: 'River Mill',
    });
  });

  it('sends the invite along, and goes back to its page once the link is over', async () => {
    const page = { returnTo: '/invite/abc/join', from: '/invite/abc', invite: 'abc' };
    const { state, cookie } = await there(page);
    const failure = { code: 'not_found', status: 404, requestId: null } as const;
    vi.mocked(askGoogle).mockResolvedValue({ ok: false, failure });
    const response = await back({ state, code: 'one-time' }, cookie);
    expect(vi.mocked(askGoogle).mock.calls[0]?.[0]).toMatchObject({ invite: 'abc' });
    expect(location(response)).toBe('/invite/abc');
  });

  it('goes back without a word when they cancelled', async () => {
    const { state, cookie } = await there({ returnTo: '/admin', from: '/north-school' });
    const response = await back({ state, error: 'access_denied' }, cookie);
    expect(location(response)).toBe('/north-school');
    expect(askGoogle).not.toHaveBeenCalled();
  });

  it.each(['no_account', 'refused', 'use_email', 'other_email'] as const)(
    'says what is wrong: %s',
    async (kind) => {
      const { state, cookie } = await there({ returnTo: '/admin', from: '/sign-in' });
      vi.mocked(askGoogle).mockResolvedValue({ ok: true, data: { kind } });
      const response = await back({ state, code: 'one-time' }, cookie);
      expect(location(response)).toBe(`/auth/google/problem?reason=${kind}&from=%2Fsign-in`);
    },
  );

  it.each([
    ['auth_unavailable', 'unavailable'],
    ['unreachable', 'unavailable'],
    ['too_many_requests', 'wait'],
    ['validation_failed', 'failed'],
  ] as const)('says %s as "%s"', async (code, reason) => {
    const { state, cookie } = await there({ returnTo: '/', from: '/sign-in' });
    const failure = { code, status: 0, requestId: null };
    vi.mocked(askGoogle).mockResolvedValue({ ok: false, failure });
    expect(location(await back({ state, code: 'one-time' }, cookie))).toContain(`reason=${reason}`);
  });

  it('takes nothing without the state of this browser, or with two', async () => {
    const { state, cookie } = await there({ returnTo: '/' });
    const other = await there({ returnTo: '/' });
    for (const [query, held] of [
      [`state=${state}&code=x`, ''],
      [`state=${state}&code=x`, other.cookie],
      [`state=${state}&state=${state}&code=x`, cookie],
      ['code=x', cookie],
    ] as const) {
      expect(location(await back(query, held))).toContain('reason=failed');
    }
    expect(askGoogle).not.toHaveBeenCalled();
  });

  it('leads somebody who is in already to their LMS, after Back or a reload', async () => {
    const response = await back('state=used&code=x', 'lms_refresh_token=a-session');
    expect(location(response)).toBe('/');
    expect(askGoogle).not.toHaveBeenCalled();
  });

  it('goes back to a page with its filters', async () => {
    const { state, cookie } = await there({ returnTo: '/admin/people?tab=2' });
    const response = await back({ state, error: 'access_denied' }, cookie);
    expect(location(response)).toBe('/admin/people?tab=2');
  });

  it('drops the oldest tab when the cookie would be too long for a browser', async () => {
    const long = (tab: number) => `/courses?tab=${tab}&q=${'x'.repeat(370)}`;
    let cookie = '';
    let newest = '';
    for (const tab of [1, 2, 3]) {
      const response = await press({ returnTo: long(tab), from: long(tab) }, { cookie });
      cookie = cookieOf(response);
      newest = stateOf(response);
      expect(cookie.length).toBeLessThan(3600);
    }
    expect(location(await back({ state: newest, error: 'access_denied' }, cookie))).toBe(long(3));
  });

  it('works for each of two tabs', async () => {
    const first = await press({ returnTo: '/admin' });
    const second = await press({ returnTo: '/learner' }, { cookie: cookieOf(first) });
    vi.mocked(askGoogle).mockResolvedValue({ ok: true, data: { kind: 'no_account' } });
    const response = await back({ state: stateOf(first), code: 'x' }, cookieOf(second));
    expect(location(response)).toContain('reason=no_account');
    const later = await back({ state: stateOf(second), code: 'x' }, cookieOf(response));
    expect(location(later)).toContain('reason=no_account');
  });

  it.each([
    'https://evil.example.test/',
    '//evil.example.test',
    '/.//evil.example.test',
    '/auth/x',
  ])('never leads to %s', async (address) => {
    const { state, cookie } = await there({ returnTo: address, from: address });
    expect(location(await back({ state, error: 'access_denied' }, cookie))).toBe('/');
  });
});
