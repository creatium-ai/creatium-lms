import { COMPANY_HEADERS } from '@open-lms/contracts';
import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { companyHeaders, lostOpenLms } from '../open-lms';
import { forLms, markPageLms } from '../page-param';

const now = vi.hoisted(() => ({ cookie: undefined as string | undefined, headers: new Headers() }));
vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        name === 'lms_company' && now.cookie ? { value: now.cookie } : undefined,
    }),
  headers: () => Promise.resolve(now.headers),
}));

const ONE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const TWO = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a02';

beforeEach(() => {
  now.cookie = undefined;
  now.headers = new Headers();
});

it('passes on the LMS opened last and the one the page was made for', async () => {
  expect(await companyHeaders()).toEqual({});
  now.cookie = ONE;
  now.headers.set(COMPANY_HEADERS.page, TWO);
  expect(await companyHeaders()).toEqual({
    [COMPANY_HEADERS.open]: ONE,
    [COMPANY_HEADERS.page]: TWO,
  });
});

it('never takes the opened LMS or an invite from what the browser says in a header', async () => {
  now.headers.set(COMPANY_HEADERS.open, TWO);
  now.headers.set(COMPANY_HEADERS.invite, 'a-link');
  expect(await companyHeaders()).toEqual({});
});

it('keeps a page that names no real LMS refused, and drops a cookie that holds none', async () => {
  now.cookie = 'x\r\ny';
  now.headers.set(COMPANY_HEADERS.page, 'undefined');
  expect(await companyHeaders()).toEqual({ [COMPANY_HEADERS.page]: 'none' });
});

it('lets a plain form say it in the address, for our own calls only', () => {
  const marked = (path: string) => {
    const request = new NextRequest(`https://learn.example.test${path}`);
    markPageLms(request);
    return request.headers.get(COMPANY_HEADERS.page);
  };
  expect(forLms('/learner-api/open', null)).toBe('/learner-api/open');
  expect(marked(forLms('/learner-api/open', ONE))).toBe(ONE);
  expect(marked('/learner-api/open')).toBeNull();
  expect(marked(`/admin/analytics/export?days=30&lms=${ONE}`)).toBe(ONE);
  expect(marked(`/admin?lms=${ONE}`)).toBeNull();
});

it.each([
  ['nothing was open', undefined, false],
  ['the same one is open', ONE.toUpperCase(), false],
  ['the cookie holds no LMS', 'x', false],
  ['the API answered from another one', TWO, true],
])('knows whether the open LMS was lost: %s', async (_case, cookie, lost) => {
  now.cookie = cookie;
  expect(await lostOpenLms(ONE)).toBe(lost);
});
