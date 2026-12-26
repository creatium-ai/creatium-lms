import { setTimeout as serverTimeout } from 'node:timers';
import { cleanup, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetRequest, request as asked } from '../../../test/next-headers';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import AdminShellLayout from '../../admin/(shell)/layout';
import { GET as finish } from '../../auth/callback/route';
import { GET as start } from '../../auth/sign-in/route';
import { GET as home } from '../../route';
import { ATTEMPT_COOKIE } from '../attempt';
import { renewSession } from '../renew';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from '../token-cookies';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);

// The browser's Back after a sign-in asks for the callback again, whose attempt is used up.
const WEB = 'https://lms.example.test';
const PROBLEM = '/auth/problem?reason=failed';
const ACCESS = { [ACCESS_TOKEN_COOKIE]: 'aaa.bbb.ccc' };
const REFRESH = { [REFRESH_TOKEN_COOKIE]: 'refresh-1' };
type Cookies = Record<string, string>;
const outside = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', outside);
  // renew.ts runs on the server, whose timers can be let go of.
  vi.stubGlobal('setTimeout', serverTimeout);
  vi.stubEnv('LMS_WEB_URL', WEB);
  vi.stubEnv('OIDC_ISSUER', 'https://id.example.test/realms/lms');
  vi.stubEnv('API_BASE_URL', 'http://api:4000');
  outside.mockReset();
  resetRequest();
  resetNavigation('/');
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const request = (path: string, cookies: Cookies): NextRequest =>
  new NextRequest(WEB + path, {
    headers: {
      cookie: Object.entries(cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join('; '),
    },
  });
const target = (response: Response) => response.headers.get('location');
const back = (cookies: Cookies, query = 'code=used&state=over') =>
  finish(request(`/auth/callback?${query}`, cookies));

it.each<[string, Cookies]>([
  ['a session', { ...ACCESS, ...REFRESH }],
  ['a session with an access token alone', ACCESS],
  ['a session whose access token has to be renewed', REFRESH],
])('leads someone with %s to the start address, and changes nothing', async (_what, cookies) => {
  const response = await back(cookies);
  expect(target(response)).toBe('/');
  expect(response.headers.getSetCookie()).toEqual([]);
  expect(outside).not.toHaveBeenCalled();
});

it.each<[string, Cookies]>([
  ['no cookies', {}],
  ['only empty ones', { [ACCESS_TOKEN_COOKIE]: '', [REFRESH_TOKEN_COOKIE]: '' }],
])('still says that sign-in did not finish with %s', async (_what, cookies) => {
  expect(target(await back(cookies))).toBe(PROBLEM);
});

it('takes nothing from the address, whoever wrote it', async () => {
  for (const query of [
    'code=theirs&state=theirs',
    'returnTo=https://evil.example.test/&state=theirs&code=theirs',
    'returnTo=/admin/people&error=access_denied',
  ]) {
    const response = await back(ACCESS, query);
    expect(target(response)).toBe('/');
    expect(response.headers.getSetCookie()).toEqual([]);
  }
  expect(outside).not.toHaveBeenCalled();
});

it('lets a sign-in of a second tab go its own way', async () => {
  const begun = start(request('/auth/sign-in?returnTo=/admin/people', ACCESS));
  const state = new URL(target(begun) ?? '').searchParams.get('state');
  const [attempt = ''] = begun.headers.getSetCookie()[0]?.split(';') ?? [];
  const cookies = { ...ACCESS, [ATTEMPT_COOKIE]: attempt.slice(ATTEMPT_COOKIE.length + 1) };
  expect(target(await back(cookies))).toBe('/');

  outside.mockResolvedValueOnce(Response.json({ access_token: 'new.new.new', expires_in: 300 }));
  const done = await back(cookies, `code=c&state=${state}`);
  expect(target(done)).toBe('/admin/people');
  expect(done.headers.getSetCookie().join()).toContain('new.new.new');
});

/** The start address as the browser asks for it: the proxy first, then the route. */
async function openHome(cookies: Cookies): Promise<unknown> {
  const passed = request('/', cookies);
  await renewSession(passed);
  asked.cookies = Object.fromEntries(
    passed.cookies.getAll().map(({ name, value }) => [name, value]),
  );
  await expect(home()).rejects.toThrow('NEXT_REDIRECT');
  return navigation.redirect.mock.lastCall?.[0];
}

it.each<[string, Cookies]>([
  ['both cookies', { ...ACCESS, ...REFRESH }],
  ['the access cookie', ACCESS],
  ['the refresh cookie', REFRESH],
])('comes to rest on the sign-in page when %s no longer work', async (_what, cookies) => {
  outside.mockImplementation(async (address) =>
    String(address).startsWith('http://api:4000')
      ? Response.json({ error: { code: 'unauthenticated' } }, { status: 401 })
      : Response.json({ error: 'invalid_grant' }, { status: 400 }),
  );
  expect(target(await back(cookies))).toBe('/');
  expect(await openHome(cookies)).toBe('/admin');
  navigation.redirect.mockClear();
  renderInTheme(await AdminShellLayout({ children: null }));
  expect(navigation.redirect).not.toHaveBeenCalled();
  expect(screen.getByRole('region', { name: 'Sign in' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
});
