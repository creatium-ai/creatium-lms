// @vitest-environment node
import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as finish } from '../../auth/callback/route';
import { GET as start, POST as startWithEmail } from '../../auth/sign-in/route';
import { POST as signOut } from '../../auth/sign-out/route';
import { ATTEMPT_COOKIE, ATTEMPT_SECONDS } from '../attempt';
import { renewSession } from '../renew';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from '../token-cookies';

const lms = vi.hoisted(() => ({ companyLeft: vi.fn() }));
vi.mock('../../_lms/company-left', () => lms);

const WEB = 'https://lms.example.test';
const ISSUER = 'https://id.example.test/realms/lms';
const PRIVATE = 'http://keycloak:8080/realms/lms/protocol/openid-connect';
const TOKENS = {
  access_token: 'aaa.bbb.ccc',
  refresh_token: 'refresh-1',
  expires_in: 300,
  refresh_expires_in: 1800,
};
const keycloak = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', keycloak);
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('LMS_WEB_URL', WEB);
  vi.stubEnv('OIDC_ISSUER', ISSUER);
  vi.stubEnv('OIDC_INTERNAL_ISSUER', 'http://keycloak:8080/realms/lms/');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  keycloak.mockReset();
  lms.companyLeft.mockReset().mockImplementation(async ({ cookies }: NextRequest) => ({
    address: null,
    refreshToken: cookies.get(REFRESH_TOKEN_COOKIE)?.value,
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function request(path: string, cookies: Record<string, string> = {}, init: object = {}) {
  const cookie = Object.entries(cookies).map(([name, value]) => `${name}=${value}`);
  return new NextRequest(WEB + path, {
    ...init,
    headers: { cookie: cookie.join('; '), 'sec-fetch-site': 'same-origin' },
  });
}

/** Cookies set by a response, with their attributes. */
const setCookies = (response: Response) =>
  Object.fromEntries(
    response.headers.getSetCookie().map((line) => {
      const [pair = '', ...attributes] = line.split('; ');
      const at = pair.indexOf('=');
      return [pair.slice(0, at), { value: pair.slice(at + 1), attributes: attributes.join('; ') }];
    }),
  );

const target = (response: Response) => response.headers.get('location');
const sent = (call = 0) => Object.fromEntries(keycloak.mock.calls[call]?.[1]?.body as never);

const attemptsAfter = (response: Response) => ({
  [ATTEMPT_COOKIE]: setCookies(response)[ATTEMPT_COOKIE]?.value ?? '',
});

function begin(query = '', cookies = {}) {
  const response = start(request(`/auth/sign-in${query}`, cookies));
  const cookie = setCookies(response)[ATTEMPT_COOKIE];
  const url = new URL(target(response) ?? '');
  return { url, cookie, state: url.searchParams.get('state'), attempt: attemptsAfter(response) };
}

const callback = (state: string | null, cookies: Record<string, string>, query = 'code=c') =>
  finish(request(`/auth/callback?${query}&state=${state}`, cookies));

// The problem page's sign-in form submits its path and query as returnTo.
const retry = (problem: Response, cookies: Record<string, string>) =>
  begin(`?${new URLSearchParams({ returnTo: target(problem) ?? '' })}`, cookies);

const packed = (value: unknown) => ({
  [ATTEMPT_COOKIE]: Buffer.from(JSON.stringify(value)).toString('base64url'),
});

describe('signing in from more than one tab', () => {
  it.each(['first', 'second'])(
    "uses each tab's page and verifier once when the %s tab finishes first",
    async (earlier) => {
      const first = begin('?returnTo=/courses');
      const second = begin('?returnTo=/admin/people', first.attempt);
      const tabs = [
        { ...first, page: '/courses' },
        { ...second, page: '/admin/people' },
      ];
      let cookies = second.attempt;
      const order = earlier === 'first' ? tabs : tabs.reverse();
      for (const [index, tab] of order.entries()) {
        keycloak.mockResolvedValueOnce(Response.json(TOKENS));
        const done = await callback(tab.state, cookies);
        expect(target(done)).toBe(tab.page);
        const challenge = createHash('sha256')
          .update(sent(index).code_verifier)
          .digest('base64url');
        expect(challenge).toBe(tab.url.searchParams.get('code_challenge'));
        cookies = attemptsAfter(done);
        const replay = await callback(tab.state, cookies);
        expect(target(replay)).toBe('/auth/problem?reason=failed');
        expect(setCookies(replay)).toEqual({});
      }
      expect(keycloak).toHaveBeenCalledTimes(2);
      expect(cookies[ATTEMPT_COOKIE]).toBe('');
    },
  );

  it('keeps a sign-in started before an email form was submitted', async () => {
    const first = begin('?returnTo=/courses');
    const form = request('/auth/sign-in', first.attempt, {
      method: 'POST',
      body: new URLSearchParams({ email: 'ada@example.test', returnTo: '/admin' }),
    });
    const second = await startWithEmail(form);
    const state = /name="state" value="([^"]+)"/.exec(await second.text())?.[1];
    keycloak.mockImplementation(async () => Response.json(TOKENS));
    const done = await callback(first.state, attemptsAfter(second));
    expect(target(done)).toBe('/courses');
    expect(target(await callback(state ?? null, attemptsAfter(done)))).toBe('/admin');
  });

  it('expires an attempt from its own start even while a newer one is live', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.now();
    const first = begin('?returnTo=/courses');
    vi.setSystemTime(now + 60_000);
    const second = begin('?returnTo=/admin', first.attempt);
    vi.setSystemTime(now + ATTEMPT_SECONDS * 1000);
    expect(target(await callback(first.state, first.attempt))).toBe('/auth/problem?reason=failed');
    const expired = await callback(first.state, second.attempt);
    expect(target(expired)).toBe('/auth/problem?reason=failed');
    expect(keycloak).not.toHaveBeenCalled();
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    expect(target(await callback(second.state, second.attempt))).toBe('/admin');
  });

  it("does not reset the older attempt's lifetime when the newer one finishes", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const first = begin('?returnTo=/courses');
    vi.setSystemTime(Date.now() + 60_000);
    const second = begin('?returnTo=/admin', first.attempt);
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    const done = await callback(second.state, second.attempt);
    expect(setCookies(done)[ATTEMPT_COOKIE]?.attributes).toMatch(/Max-Age=1740/);
  });

  it('drops only the oldest of six short attempts', async () => {
    const first = begin('?returnTo=/1');
    const second = begin('?returnTo=/2', first.attempt);
    let cookies = second.attempt;
    for (let page = 3; page <= 6; page++) {
      cookies = begin(`?returnTo=/${page}`, cookies).attempt;
    }
    expect(target(await callback(first.state, cookies))).toBe('/auth/problem?reason=failed');
    expect(keycloak).not.toHaveBeenCalled();
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    expect(target(await callback(second.state, cookies))).toBe('/2');
  });

  it('bounds the encoded cookie even with 1000-character pages, keeping the newest', async () => {
    const path = '/courses?filter=' + 'a'.repeat(983);
    const first = begin(`?returnTo=${encodeURIComponent(path + '1')}`);
    const second = begin(`?returnTo=${encodeURIComponent(path + '2')}`, first.attempt);
    const last = begin(`?returnTo=${encodeURIComponent(path + '3')}`, second.attempt);
    expect(last.attempt[ATTEMPT_COOKIE].length).toBeLessThanOrEqual(3500);
    expect(target(await callback(first.state, last.attempt))).toBe('/auth/problem?reason=failed');
    keycloak.mockImplementation(async () => Response.json(TOKENS));
    const done = await callback(last.state, last.attempt);
    expect(target(done)).toBe(path + '3');
    expect(target(await callback(second.state, attemptsAfter(done)))).toBe(path + '2');
  });

  it.each(['error=access_denied', 'code=private-code'])(
    'retries only the failed tab after %s',
    async (query) => {
      const first = begin('?returnTo=/admin/people%3Fsearch%3Dasha');
      const second = begin('?returnTo=/courses', first.attempt);
      keycloak.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
      const failed = await callback(first.state, second.attempt, query);
      expect(target(failed)).toMatch(/^\/auth\/problem\?reason=failed&retry=[\w-]+$/);
      const reference = new URL(target(failed) ?? '', WEB).searchParams.get('retry');
      expect(reference).not.toBe('private-code');
      expect(Buffer.from(second.attempt[ATTEMPT_COOKIE], 'base64url').toString()).not.toContain(
        reference,
      );
      const cookies = attemptsAfter(failed);
      keycloak.mockReset().mockImplementation(async () => Response.json(TOKENS));
      expect(target(await callback(first.state, cookies))).toBe('/auth/problem?reason=failed');
      expect(keycloak).not.toHaveBeenCalled();
      const again = retry(failed, cookies);
      expect(again.state).not.toBe(first.state);
      const done = await callback(again.state, again.attempt);
      expect(target(done)).toBe('/admin/people?search=asha');
      expect(target(await callback(second.state, attemptsAfter(done)))).toBe('/courses');
    },
  );

  it('keeps two problem pages separate and uses each retry reference only once', async () => {
    const first = begin('?returnTo=/courses');
    const second = begin('?returnTo=/admin', first.attempt);
    const one = await callback(first.state, second.attempt, 'error=access_denied');
    const two = await callback(second.state, attemptsAfter(one), 'error=access_denied');
    expect(keycloak).not.toHaveBeenCalled();
    const again = retry(one, attemptsAfter(two));
    const other = retry(two, again.attempt);
    const repeated = retry(one, other.attempt);
    keycloak.mockImplementation(async () => Response.json(TOKENS));
    const done = await callback(again.state, repeated.attempt);
    expect(target(done)).toBe('/courses');
    const next = await callback(other.state, attemptsAfter(done));
    expect(target(next)).toBe('/admin');
    expect(target(await callback(repeated.state, attemptsAfter(next)))).toBe('/');
  });

  it("never borrows another tab's destination for an unknown state", async () => {
    const first = begin('?returnTo=/admin/people');
    const failed = await callback('older-tab', first.attempt);
    expect(setCookies(failed)).toEqual({});
    const again = retry(failed, first.attempt);
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    expect(target(await callback(again.state, again.attempt))).toBe('/');
  });

  it('leaves room for the session cookies when starting and finishing', async () => {
    const access = 'a'.repeat(3500);
    const refresh = 'r'.repeat(3500);
    const tokens = { [ACCESS_TOKEN_COOKIE]: access, [REFRESH_TOKEN_COOKIE]: refresh };
    const first = begin(`?returnTo=/${'a'.repeat(999)}`);
    const second = begin('?returnTo=/admin', first.attempt);
    keycloak.mockResolvedValueOnce(
      Response.json({
        ...TOKENS,
        access_token: access,
        refresh_token: refresh,
      }),
    );
    const done = await callback(second.state, second.attempt);
    const remaining = attemptsAfter(done);
    expect(remaining[ATTEMPT_COOKIE].length + access.length + refresh.length).toBeLessThan(8000);
    keycloak.mockImplementation(async () => Response.json(TOKENS));
    expect(target(await callback(first.state, remaining))).toBe('/');
    const next = begin(`?returnTo=/${'b'.repeat(999)}`, tokens);
    expect(next.attempt[ATTEMPT_COOKIE].length + access.length + refresh.length).toBeLessThan(8000);
    expect(target(await callback(next.state, next.attempt))).toBe('/');
  });

  it('allows for renewal in another tab when the access token has run out', () => {
    const pending = begin(`?returnTo=/${'a'.repeat(999)}`, { [REFRESH_TOKEN_COOKIE]: 'renew' });
    expect(pending.attempt[ATTEMPT_COOKIE].length + 7000).toBeLessThan(8000);
  });
});

describe('signing in', () => {
  it('sends the browser to the public Keycloak with PKCE, and exchanges the code privately', async () => {
    const { url, cookie, attempt } = begin('?returnTo=/admin/people');
    expect(url.origin + url.pathname).toBe(`${ISSUER}/protocol/openid-connect/auth`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'lms-web',
      redirect_uri: `${WEB}/auth/callback`,
      response_type: 'code',
      code_challenge_method: 'S256',
    });
    expect(cookie?.attributes).toMatch(/Path=\/auth;.*Secure; HttpOnly; SameSite=lax/i);

    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    const state = url.searchParams.get('state');
    const done = await finish(request(`/auth/callback?code=c1&state=${state}`, attempt));
    expect([done.status, target(done)]).toEqual([303, '/admin/people']);
    expect(keycloak.mock.calls[0]?.[0]).toBe(`${PRIVATE}/token`);
    const fields = sent();
    expect(fields).toMatchObject({
      grant_type: 'authorization_code',
      code: 'c1',
      redirect_uri: `${WEB}/auth/callback`,
    });
    const challenge = createHash('sha256').update(fields.code_verifier).digest('base64url');
    expect(url.searchParams.get('code_challenge')).toBe(challenge);

    const cookies = setCookies(done);
    expect(cookies[ACCESS_TOKEN_COOKIE]?.value).toBe('aaa.bbb.ccc');
    expect(cookies[ACCESS_TOKEN_COOKIE]?.attributes).toMatch(/Max-Age=270;.*Secure; HttpOnly/i);
    expect(cookies[REFRESH_TOKEN_COOKIE]?.attributes).toMatch(/Max-Age=1800;.*Secure; HttpOnly/i);
    expect(cookies[ATTEMPT_COOKIE]?.attributes).toMatch(/Max-Age=0/);
  });

  it('passes the chosen provider on to Keycloak, but no email from an address', () => {
    const { url } = begin('?email=ada%40example.test&provider=school');
    // The random codes in the address can spell a name, but never an @.
    expect(url.href).not.toMatch(/ada(@|%(25)*40)/);
    expect(url.searchParams.get('kc_idp_hint')).toBe('school');
  });

  it('never returns to another site', async () => {
    const { url, attempt } = begin('?returnTo=/.//evil.example');
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    const state = url.searchParams.get('state');
    const done = await finish(request(`/auth/callback?code=c&state=${state}`, attempt));
    expect(target(done)).toBe('/');
  });

  it('checks the page to return to again when the cookie comes back', async () => {
    const { state, attempt } = begin('?returnTo=/courses');
    const entries = JSON.parse(Buffer.from(attempt[ATTEMPT_COOKIE], 'base64url').toString());
    entries[0].returnTo = 'https://evil.example/';
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    expect(target(await callback(state, packed(entries)))).toBe('/');
  });

  it('accepts a pending sign-in from before the upgrade', async () => {
    const old = { state: 'old', verifier: 'one', returnTo: '/courses' };
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    const done = await callback('old', packed(old));
    expect(target(done)).toBe('/courses');
    expect(setCookies(done)[ATTEMPT_COOKIE]?.attributes).toMatch(/Max-Age=0/);
  });

  it('refuses ambiguous states and damaged entries without exchanging a code', async () => {
    const entry = { state: 'same', verifier: 'one', returnTo: '/courses', startedAt: Date.now() };
    for (const cookie of [
      packed([entry, { ...entry, verifier: 'two', returnTo: '/admin' }]),
      packed([{ ...entry, startedAt: 'yesterday' }]),
      packed([{ ...entry, startedAt: Date.now() + 60_000 }]),
      packed([null]),
    ]) {
      expect(target(await callback('same', cookie))).toBe('/auth/problem?reason=failed');
    }
    const { state, attempt } = begin();
    expect(target(await callback(state, attempt, `code=c&state=${state}`))).toBe(
      '/auth/problem?reason=failed',
    );
    expect(keycloak).not.toHaveBeenCalled();
  });

  it('refuses a code this browser did not ask for', async () => {
    const { url, attempt } = begin();
    const state = url.searchParams.get('state');
    for (const [query, cookies] of [
      [`?code=c&state=${state}`, {}],
      ['?code=c&state=other', attempt],
      ['?code=c', attempt],
      [`?code=c&state=${state}`, { [ATTEMPT_COOKIE]: 'not-json' }],
      ['?code=c', { [ATTEMPT_COOKIE]: 'not-json' }],
    ] as const) {
      const done = await finish(request(`/auth/callback${query}`, cookies));
      expect(target(done)).toBe('/auth/problem?reason=failed');
      expect(setCookies(done)[ACCESS_TOKEN_COOKIE]).toBeUndefined();
    }
    expect(keycloak).not.toHaveBeenCalled();
  });

  it.each([
    ['a used code', () => Response.json({ error: 'invalid_grant' }, { status: 400 }), 'failed'],
    [
      'a wrong client',
      () => Response.json({ error: 'invalid_client' }, { status: 401 }),
      'unavailable',
    ],
    ['a proxy error page', () => new Response('<html>', { status: 502 }), 'unavailable'],
    [
      'a token too long to keep',
      () => Response.json({ ...TOKENS, access_token: 'a'.repeat(6995) }),
      'failed',
    ],
    [
      'a refresh token too long for one cookie',
      () => Response.json({ ...TOKENS, refresh_token: 'r'.repeat(4096) }),
      'failed',
    ],
  ])('explains %s', async (_name, answer, reason) => {
    const { url, attempt } = begin();
    keycloak.mockResolvedValueOnce(answer());
    const state = url.searchParams.get('state');
    const done = await finish(request(`/auth/callback?code=c&state=${state}`, attempt));
    expect(target(done)).toMatch(new RegExp(`^/auth/problem\\?reason=${reason}&retry=[\\w-]+$`));
    expect(setCookies(done)[ACCESS_TOKEN_COOKIE]).toBeUndefined();
  });

  it.each(['OIDC_ISSUER', 'LMS_WEB_URL'])('says so when %s is missing', (name) => {
    vi.stubEnv(name, '');
    expect(target(start(request('/auth/sign-in')))).toBe('/auth/problem?reason=not_configured');
  });

  it('finds the realm at the address of our own Keycloak when no issuer is set', () => {
    vi.stubEnv('OIDC_ISSUER', '');
    vi.stubEnv('KEYCLOAK_PUBLIC_URL', 'https://auth-x.onrender.com/');
    const { origin, pathname } = begin().url;
    expect(origin + pathname).toBe(
      'https://auth-x.onrender.com/realms/lms/protocol/openid-connect/auth',
    );
  });

  it('leaves Secure off on plain http, or the browser would drop the cookies', () => {
    vi.stubEnv('LMS_WEB_URL', 'http://localhost:3000');
    expect(begin().cookie?.attributes).not.toMatch(/secure/i);
  });
});

describe('staying signed in', () => {
  const forwarded = (response: Response) => response.headers.get('x-middleware-request-cookie');

  it('does nothing while the access token lasts, or when nobody is signed in', async () => {
    await renewSession(request('/', { [ACCESS_TOKEN_COOKIE]: 'a', [REFRESH_TOKEN_COOKIE]: 'r' }));
    await renewSession(request('/'));
    expect(keycloak).not.toHaveBeenCalled();
  });

  it('renews once for a page and its parallel requests, and gives each the new token', async () => {
    const access = 'a'.repeat(3500) + 'b';
    keycloak.mockResolvedValueOnce(Response.json({ ...TOKENS, access_token: access }));
    const open = () => renewSession(request('/', { [REFRESH_TOKEN_COOKIE]: 'renew-1' }));
    const responses = await Promise.all([open(), open()]);
    expect(keycloak).toHaveBeenCalledTimes(1);
    expect(sent()).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'renew-1' });
    for (const response of responses) {
      expect(forwarded(response)).toContain(`${ACCESS_TOKEN_COOKIE}.1=b`);
      expect(setCookies(response)[ACCESS_TOKEN_COOKIE]?.value).toHaveLength(3500);
      expect(setCookies(response)[REFRESH_TOKEN_COOKIE]?.value).toBe('refresh-1');
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    }
  });

  it('treats an ended sign-in as signed out, without touching a newer one', async () => {
    keycloak.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    const ended = await renewSession(request('/', { [REFRESH_TOKEN_COOKIE]: 'ended', other: '1' }));
    expect(forwarded(ended)).toBe('other=1');
    expect(setCookies(ended)).toEqual({});
  });

  it('keeps the sign-in while Keycloak is away, and asks again next time', async () => {
    const open = () => renewSession(request('/', { [REFRESH_TOKEN_COOKIE]: 'away' }));
    keycloak.mockRejectedValueOnce(new TypeError('fetch failed'));
    const away = await open();
    expect([forwarded(away), setCookies(away)]).toEqual([`${REFRESH_TOKEN_COOKIE}=away`, {}]);
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    expect(setCookies(await open())[ACCESS_TOKEN_COOKIE]?.value).toBe('aaa.bbb.ccc');
  });
});

describe('signing out', () => {
  const leave = (cookies = {}) => signOut(request('/auth/sign-out', cookies, { method: 'POST' }));

  it('ends the Keycloak session and removes the cookies', async () => {
    keycloak.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const done = await leave({ [REFRESH_TOKEN_COOKIE]: 'r1' });
    expect(keycloak.mock.calls[0]?.[0]).toBe(`${PRIVATE}/logout`);
    expect(sent()).toMatchObject({ client_id: 'lms-web', refresh_token: 'r1' });
    expect([done.status, target(done)]).toEqual([303, '/']);
    for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
      expect(setCookies(done)[name]?.attributes).toMatch(/Max-Age=0/);
    }
  });

  it.each([
    ['/admin/people?search=asha', '/admin/people?search=asha'],
    ['https://evil.example/', '/'],
    ['//evil.example', '/'],
    ['/auth/sign-in', '/'],
  ])('comes back to the page the form names when it is ours: %s', async (returnTo, expected) => {
    keycloak.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const form = new NextRequest(`${WEB}/auth/sign-out`, {
      method: 'POST',
      headers: { cookie: `${REFRESH_TOKEN_COOKIE}=r1`, 'sec-fetch-site': 'same-origin' },
      body: new URLSearchParams({ returnTo }),
    });
    expect(target(await signOut(form))).toBe(expected);
  });

  it.each([
    ['the admin menu', undefined, '/north-1'],
    ['the learner menu', '/learner', '/north-1'],
    ['any other page', '/courses/a', '/courses/a'],
  ])("ends from %s at the company's own address: %s", async (_from, returnTo, expected) => {
    lms.companyLeft.mockImplementation(async () => {
      expect(keycloak, 'asked while still signed in').not.toHaveBeenCalled();
      return { address: 'north-1', refreshToken: 'r2' };
    });
    keycloak.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const form = new NextRequest(`${WEB}/auth/sign-out`, {
      method: 'POST',
      headers: { cookie: `${REFRESH_TOKEN_COOKIE}=r1`, 'sec-fetch-site': 'same-origin' },
      body: new URLSearchParams(returnTo ? { returnTo } : {}),
    });
    expect(target(await signOut(form))).toBe(expected);
    const ended = expected === '/north-1' ? 'r2' : 'r1';
    expect(sent(), 'ends the session with the token that is good now').toMatchObject({
      refresh_token: ended,
    });
  });

  it('is done when the session had already ended', async () => {
    keycloak.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    expect(target(await leave({ [REFRESH_TOKEN_COOKIE]: 'r1' }))).toBe('/');
  });

  it.each([
    ['nothing answered', () => Promise.reject(new TypeError('fetch failed'))],
    ['a proxy refused', () => Promise.resolve(new Response('<html>', { status: 400 }))],
  ])("goes to Keycloak's own page when %s", async (_name, answer) => {
    keycloak.mockImplementationOnce(answer);
    const url = new URL(target(await leave({ [REFRESH_TOKEN_COOKIE]: 'r1' })) ?? '');
    expect(url.origin + url.pathname).toBe(`${ISSUER}/protocol/openid-connect/logout`);
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(`${WEB}/`);
  });

  it("comes back from Keycloak's own page to the page the form names", async () => {
    const form = new NextRequest(`${WEB}/auth/sign-out`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin' },
      body: new URLSearchParams({ returnTo: '/learner' }),
    });
    const url = new URL(target(await signOut(form)) ?? '');
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(`${WEB}/learner`);
  });

  it("goes to Keycloak's own page when this browser has no refresh token left", async () => {
    const url = new URL(target(await leave()) ?? '');
    expect(url.origin + url.pathname).toBe(`${ISSUER}/protocol/openid-connect/logout`);
    expect(keycloak).not.toHaveBeenCalled();
  });

  it('ignores a form on another site', async () => {
    const other = new NextRequest(`${WEB}/auth/sign-out`, {
      method: 'POST',
      headers: { cookie: `${REFRESH_TOKEN_COOKIE}=r1`, 'sec-fetch-site': 'cross-site' },
    });
    expect((await signOut(other)).status).toBe(403);
    expect(keycloak).not.toHaveBeenCalled();
  });
});

describe('signing in again for a change to the account', () => {
  it.each([
    ['?again=1', 'login', null],
    ['?setup=two-step', 'login', 'CONFIGURE_TOTP'],
    ['?setup=UPDATE_PASSWORD', null, null],
    ['?again=0', null, null],
    ['', null, null],
  ])('%s asks Keycloak for prompt %s and action %s', (query, prompt, action) => {
    const { url } = begin(query);
    expect(url.searchParams.get('prompt')).toBe(prompt);
    expect(url.searchParams.get('kc_action')).toBe(action);
  });

  it('comes back to the settings page when the set-up is canceled', async () => {
    const { state, attempt } = begin('?setup=two-step&returnTo=/admin/settings/account');
    keycloak.mockResolvedValueOnce(Response.json(TOKENS));
    const done = await callback(state, attempt, 'code=c&kc_action_status=cancelled');
    expect(target(done)).toBe('/admin/settings/account');
  });
});
