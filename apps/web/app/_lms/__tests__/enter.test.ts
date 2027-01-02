import { COMPANY_HEADERS } from '@open-lms/contracts';
import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { api, askedWith, cookieOf, personIn, PINE, link } from './enter-fixture';
import { proxy } from '../../../proxy';
import { managerOfATeam } from '../../../test/me';
import { GET as startByLink, POST as signIn } from '../../auth/sign-in/route';
import { GET as open } from '../../account/lms/open/route';
import { GET as join } from '../../invite/[token]/join/route';

const { LOCATION, READ, ADMIN, LEARNER, ACCOUNT, WEEKLY, TOKEN } = link;
const opening = (query: string) =>
  open(new NextRequest(`https://learn.example.org/account/lms/open?${query}`));

it.each([`id=${PINE}`, 'address=pine'])('opens an LMS of the account by %s', async (query) => {
  api.fetchMe.mockResolvedValue(personIn(PINE, [READ]));
  const response = await opening(query);
  expect(askedWith()).toEqual({ [COMPANY_HEADERS.open]: PINE });
  expect(response.headers.get(LOCATION)).toBe(ADMIN);
  expect(cookieOf(response)).toMatch(new RegExp(`lms_company=${PINE};.*HttpOnly`, 'i'));
});

it('goes on with the setup of an LMS that was just made, inside that LMS', async () => {
  api.fetchMe.mockResolvedValue(personIn(PINE, [READ]));
  const response = await opening(`id=${PINE}&setup=new`);
  expect(response.headers.get(LOCATION)).toBe(`/admin/setup?step=brand&new=${PINE}`);
  expect(cookieOf(response)).toContain(`lms_company=${PINE};`);
  api.fetchMe.mockResolvedValue(personIn(PINE));
  expect((await opening(`id=${PINE}&setup=new`)).headers.get(LOCATION)).toBe(LEARNER);
});

it.each([
  [LEARNER, [READ], LEARNER],
  [ADMIN, [READ], ADMIN],
  [ADMIN, [], LEARNER],
  ['//evil.example', [READ], ADMIN],
])('keeps the home the person signed in at: %s with %j', async (to, permissions, home) => {
  api.fetchMe.mockResolvedValue(personIn(PINE, permissions));
  const response = await opening(new URLSearchParams({ id: PINE, to }).toString());
  expect(response.headers.get(LOCATION)).toBe(home);
});

it('opens none that is not in the account, and forgets nothing', async () => {
  const response = await opening('id=0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a99');
  expect(response.headers.get(LOCATION)).toBe(ACCOUNT);
  expect(cookieOf(response)).toBe('');
  expect(api.fetchMe).not.toHaveBeenCalled();
});

it('lets no link on another site choose by id, and still opens a company address', async () => {
  api.fetchMe.mockResolvedValue(personIn(PINE));
  const from = (query: string) =>
    open(
      new NextRequest(`https://learn.example.org/account/lms/open?${query}`, {
        headers: { 'sec-fetch-site': 'cross-site' },
      }),
    );
  expect((await from(`id=${PINE}`)).headers.get(LOCATION)).toBe(ACCOUNT);
  expect(api.fetchMe).not.toHaveBeenCalled();
  expect((await from('address=pine')).headers.get(LOCATION)).toBe(LEARNER);
});

it.each([
  ['admin downloads', 'desktop=admin', '/admin/settings/general/desktop'],
  ['learner downloads', 'desktop=1', '/settings/desktop'],
  ['learner downloads with an extra destination', 'desktop=1&to=analytics', '/settings/desktop'],
  ['the catalog', 'to=%2Flearner%2Fcatalog', '/learner/catalog'],
  ['a course', 'course=c/1', '/courses/c%2F1'],
  ['an item in a course', 'course=c/1&item=i/2', '/courses/c%2F1/items/i%2F2'],
  ['no course', '', ADMIN],
  ['their learning', 'to=/learner', LEARNER],
  ['an item alone', 'item=i/2', ADMIN],
  ['a page no link may name', 'to=%2Fadmin%2Fpeople', ADMIN],
  ['another site', 'to=%2F%2Fother.example', ADMIN],
  ['another site by a backslash', 'to=%2F%5Cother.example', ADMIN],
])('goes on to what a link to a company names: %s', async (_what, query, to) => {
  api.fetchMe.mockResolvedValue(personIn(PINE, [READ]));
  const response = await opening(`address=pine&${query}`);
  expect(response.headers.get(LOCATION)).toBe(to);
  expect(cookieOf(response)).toContain(PINE);
});

it('opens the linked company before admin settings', async () => {
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  try {
    const link = new NextRequest(
      'https://other.example.org/admin/settings/general/desktop?address=pine&id=other&to=//other.example.org',
    );
    const target = (await proxy(link)).headers.get(LOCATION);
    expect(target).toBe('https://learn.example.org/account/lms/open?address=pine&desktop=admin');
    api.fetchMe.mockResolvedValue(personIn(PINE, ['platform.manage']));
    const response = await open(new NextRequest(target!));
    expect(askedWith()).toEqual({ [COMPANY_HEADERS.open]: PINE });
    expect(cookieOf(response)).toContain(PINE);
    expect(response.headers.get(LOCATION)).toBe('/admin/settings/general/desktop');
  } finally {
    vi.unstubAllEnvs();
  }
});

it('opens admin downloads only for a company on the account', async () => {
  const response = await opening('address=oak&desktop=admin');
  expect(response.headers.get(LOCATION)).toBe(ACCOUNT);
  expect(cookieOf(response)).toBe('');
  expect(api.fetchMe).not.toHaveBeenCalled();
});

it('opens no course of a company the person is not in', async () => {
  const response = await opening('address=oak&course=c1&item=i2');
  expect(response.headers.get(LOCATION)).toBe(ACCOUNT);
  expect(cookieOf(response)).toBe('');
  expect(api.fetchMe).not.toHaveBeenCalled();
});

it('opens Analytics for a manager in the company named by the weekly email', async () => {
  api.fetchMe.mockResolvedValue({ kind: 'ok', me: { ...managerOfATeam(), organisationId: PINE } });
  expect((await opening('address=oak&to=analytics')).headers.get(LOCATION)).toBe(ACCOUNT);
  const response = await opening(WEEKLY);
  expect(askedWith()).toEqual({ [COMPANY_HEADERS.open]: PINE });
  expect(response.headers.get(LOCATION)).toBe('/admin/analytics');
  expect(cookieOf(response)).toContain(PINE);
  expect((await opening('address=pine&to=other')).headers.get(LOCATION)).toBe(ADMIN);
  api.fetchMe.mockResolvedValue(personIn(PINE, [READ]));
  expect((await opening(WEEKLY)).headers.get(LOCATION)).toBe(ADMIN);
  api.fetchMe.mockResolvedValue(personIn(PINE));
  expect((await opening(WEEKLY)).headers.get(LOCATION)).toBe(LEARNER);
});

it('opens the saved report an email names, and nothing else a link could', async () => {
  api.fetchMe.mockResolvedValue({ kind: 'ok', me: { ...managerOfATeam(), organisationId: PINE } });
  const at = async (report: string) =>
    (await opening(`${WEEKLY}&report=${report}`)).headers.get(LOCATION);
  expect(await at(PINE)).toBe(`/admin/analytics/reports/${PINE}`);
  expect(await at('..%2F..%2Fpeople')).toBe('/admin/analytics');
  api.fetchMe.mockResolvedValue(personIn(PINE));
  expect(await at(PINE)).toBe(LEARNER);
});

it.each(['analytics', '/learner/catalog'])(
  'opens no other company if membership changes on the way to %s',
  async (to) => {
    api.fetchMe.mockResolvedValue(personIn('another-company', ['progress.read']));
    const response = await opening(new URLSearchParams({ address: 'pine', to }).toString());
    expect(response.headers.get(LOCATION)).toBe(ACCOUNT);
    expect(cookieOf(response)).toBe('');
  },
);

const joining = (token: string, cookie = `lms_invite=${token}; lms_company=${PINE}`) =>
  join(new NextRequest('https://learn.example.org/', { headers: { cookie } }), {
    params: Promise.resolve({ token }),
  });

it.each(['', 'lms_invite=another-link'])(
  'joins nothing by a link alone, and shows the invite: %j',
  async (cookie) => {
    const response = await joining(TOKEN, cookie);
    expect(response.headers.get(LOCATION)).toBe('/invite/the-link');
    expect(api.fetchMe).not.toHaveBeenCalled();
    expect(cookieOf(response)).toBe('');
  },
);

it('hears a yes only from the button on the page of the invite', async () => {
  const returnTo = '/invite/the-link/join';
  const press = (site: string) =>
    signIn(
      new NextRequest('https://learn.example.org/auth/sign-in', {
        method: 'POST',
        headers: { 'sec-fetch-site': site },
        body: new URLSearchParams({ returnTo }),
      }),
    );
  expect(cookieOf(await press('same-origin'))).toMatch(
    /lms_invite=the-link; Path=\/invite;.*HttpOnly; SameSite=lax/i,
  );
  const other = await press('cross-site');
  expect([other.status, cookieOf(other)]).toEqual([403, '']);
  const linked = startByLink(
    new NextRequest(`https://learn.example.org/auth/sign-in?returnTo=${returnTo}`),
  );
  expect(cookieOf(linked)).not.toContain('lms_invite');
});

it('goes from an invite into the LMS the API answered for', async () => {
  api.fetchMe.mockResolvedValue(personIn(PINE));
  const response = await joining(TOKEN);
  expect(askedWith()).toEqual({
    [COMPANY_HEADERS.invite]: TOKEN,
    [COMPANY_HEADERS.open]: PINE,
  });
  expect(response.headers.get(LOCATION)).toBe(LEARNER);
  expect(cookieOf(response)).toContain(PINE);
});

it('goes from an invite into the admin area for someone who works there', async () => {
  api.fetchMe.mockResolvedValue(personIn(PINE, [READ]));
  expect((await joining(TOKEN)).headers.get(LOCATION)).toBe(ADMIN);
});

it('says at the invite that it is not for the account, and opens nothing', async () => {
  api.fetchMe.mockResolvedValue({ kind: 'invite_not_accepted' });
  const response = await joining(TOKEN);
  expect(response.headers.get(LOCATION)).toBe('/invite/the-link?refused=1');
  expect(cookieOf(response)).not.toContain('lms_company');
});

it('goes back to the invite when nobody is signed in', async () => {
  api.fetchMe.mockResolvedValue({ kind: 'signed_out' });
  expect((await joining(TOKEN)).headers.get(LOCATION)).toBe('/invite/the-link');
});
