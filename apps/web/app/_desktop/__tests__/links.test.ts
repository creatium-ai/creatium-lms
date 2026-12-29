// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { proxy } from '../../../proxy';
import { personWith } from '../../../test/me';
import { GET as open } from '../../account/lms/open/route';
import { GET as finish } from '../../auth/callback/route';
import { GET as start } from '../../auth/sign-in/route';

const api = vi.hoisted(() => ({ readMyLms: vi.fn(), fetchMe: vi.fn() }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: api.readMyLms }));
vi.mock('../../_api/me', () => ({ fetchMe: api.fetchMe }));
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);

const site = 'https://learn.example.org';
const me = personWith('admin');
const company = { id: me.organisationId, slug: 'pine' };
const location = (response: Response) => response.headers.get('location');

beforeEach(() => {
  vi.stubEnv('LMS_WEB_URL', site);
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ access_token: 'a.b.c', expires_in: 300 })),
  );
  api.readMyLms.mockResolvedValue({ ok: false, failure: { code: 'unauthenticated', status: 401 } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function signIn(path: string) {
  const begun = start(new NextRequest(site + path));
  const query = new URL(location(begun)!).searchParams;
  expect(query.get('lms_company')).toBe('pine');
  const state = query.get('state');
  const cookie = begun.headers.get('set-cookie')!.split(';')[0]!;
  const callback = new NextRequest(site + '/auth/callback?code=test&state=' + state, {
    headers: { cookie },
  });
  return location(await finish(callback));
}

it.each([
  ['/admin/settings/general/desktop', 'admin'],
  ['/settings/desktop', '1'],
])('returns to the linked company after signing in for %s', async (page, desktop) => {
  const extra = '&id=other&returnTo=//other.example.org&to=/admin&setup=new';
  const email = new NextRequest('https://other.example.org' + page + '?address=pine' + extra);
  const target = location(await proxy(email));
  const path = '/account/lms/open?address=pine&desktop=' + desktop;
  expect(target).toBe(site + path);
  const login = location(await open(new NextRequest(target! + '&returnTo=//other.example.org')));
  expect(login).toBe('/pine/desktop/' + desktop);
  expect(api.fetchMe).not.toHaveBeenCalled();
  const resumed = await signIn('/auth/sign-in?' + new URLSearchParams({ returnTo: login! }));
  expect(resumed).toBe(login);
  api.readMyLms.mockResolvedValue({ ok: true, data: { items: [company] } });
  api.fetchMe.mockResolvedValue({ kind: 'ok', me });
  const response = await open(new NextRequest(site + path));
  expect(location(response)).toBe(page);
  expect(response.headers.get('set-cookie')).toContain('lms_company=' + company.id);
});

it.each([
  'address=//other.example.org&desktop=admin',
  'address=auth&desktop=1',
  'address=pine&desktop=//other.example.org',
  'address=pine&desktop=1&id=other',
  'address=pine&course=sample',
])('does not carry %s through sign-in', async (query) => {
  const response = await open(new NextRequest(site + '/account/lms/open?' + query));
  expect(location(response)).toBe('/account/lms');
});

it('does not start another sign-in when the account lookup is unavailable', async () => {
  api.readMyLms.mockResolvedValue({ ok: false, failure: { code: 'unreachable', status: 0 } });
  const response = await open(new NextRequest(site + '/account/lms/open?address=pine&desktop=1'));
  expect(location(response)).toBe('/account/lms');
});

it('keeps the same safe return if the session expires while opening the company', async () => {
  api.readMyLms.mockResolvedValue({ ok: true, data: { items: [company] } });
  api.fetchMe.mockResolvedValue({ kind: 'signed_out' });
  const path = '/account/lms/open?address=pine&desktop=admin';
  const response = await open(new NextRequest(site + path + '&to=//other.example.org'));
  expect(location(response)).toBe('/pine/desktop/admin');
  expect(response.headers.has('set-cookie')).toBe(false);
});

it('drops invalid company addresses and other parameters before showing sign-in', async () => {
  const page = '/admin/settings/general/desktop';
  const email = new NextRequest(site + page + '?address=//other.example.org&returnTo=/admin');
  expect(location(await proxy(email))).toBe(site + page);
});
