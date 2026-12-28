import type { MyLms } from '@open-lms/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { loadMe } from '../../../_api/me';
import { readMyLms } from '../../../_api/my-lms';
import { afterSignIn } from '../../../_lms/after-sign-in';
import ChoosePage from '../choose/page';
import NewLmsPage from '../new/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
const browser = vi.hoisted(() => ({ last: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({ get: () => (browser.last ? { value: browser.last } : undefined) }),
}));
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../../../_api/brand', () => ({ loadBrand: async () => ({ look: null }) }));

const lms = (id: string, name: string, changes: Partial<MyLms> = {}): MyLms => ({
  id,
  name,
  slug: null,
  logo: null,
  roles: [],
  unitRoles: [],
  open: false,
  ...changes,
});
const CEDAR = lms('0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01', 'Cedar Health');
const PINE = lms('0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a02', 'Pine School', {
  roles: ['admin'],
  open: true,
});
const answer = (items: MyLms[], canCreate = false) =>
  vi.mocked(readMyLms).mockResolvedValue({ ok: true, data: { items, canCreate } });
const page = (query = {}) => ChoosePage({ searchParams: Promise.resolve(query) });

beforeEach(() => {
  browser.last = undefined;
  resetNavigation('/account/lms/choose');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), manyLms: true } });
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.mocked(readMyLms).mockReset();
});

it('names each LMS with the role there, the last one opened first', async () => {
  browser.last = PINE.id;
  answer([CEDAR, PINE]);
  render(await page());
  expect(screen.getByRole('heading', { name: 'Choose your LMS' })).toBeTruthy();
  const rows = screen.getAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual(['PPine SchoolAdmin', 'CCedar HealthLearner']);
  expect(rows[0]?.querySelector('a')?.getAttribute('href')).toBe(`/account/lms/open?id=${PINE.id}`);
  expect(screen.queryByRole('link', { name: 'New LMS' })).toBeNull();
});

it('keeps the usual order after signing out, whichever one the API opened', async () => {
  answer([CEDAR, PINE]);
  render(await page());
  expect(screen.getAllByRole('listitem')[0]?.textContent).toContain('Cedar Health');
});

it('opens the home they signed in at, and passes on no other address', async () => {
  answer([CEDAR, PINE]);
  render(await page({ to: '/learner' }));
  const links = () => screen.getAllByRole('listitem').map((row) => row.querySelector('a')?.search);
  expect(links()[0]).toBe(`?id=${CEDAR.id}&to=%2Flearner`);
  cleanup();
  render(await page({ to: 'https://evil.example' }));
  expect(links()[0]).toBe(`?id=${CEDAR.id}`);
});

it('offers a new one to those who may make it', async () => {
  answer([CEDAR, PINE], true);
  render(await page());
  expect(screen.getByRole('link', { name: 'New LMS' }).getAttribute('href')).toBe(
    '/account/lms/new',
  );
});

it.each([
  ['account_limit', /You have made as many LMSs/],
  ['full', /This site cannot take more LMSs/],
] as const)('shows %s from sign-up even when the form is no longer offered', async (why, text) => {
  answer([PINE], false);
  const refused = { name: 'Birch Bay', slug: 'birch-bay', why };
  browser.last = Buffer.from(JSON.stringify(refused)).toString('base64url');
  render(await NewLmsPage({ searchParams: Promise.resolve({ refused: '1' }) }));
  expect(screen.getByText(text)).toBeTruthy();
});

it.each([
  [{}, '/learner'],
  [{ to: '/learner' }, '/learner'],
  // A learner would only be refused there.
  [{ to: '/admin' }, '/learner'],
  [{ to: 'https://evil.example' }, '/learner'],
  [{ to: '/account/lms/open?id=a' }, '/learner'],
])('leads someone with one LMS straight on: %j', async (query, home) => {
  answer([PINE]);
  await expect(page(query)).rejects.toThrow(`NEXT_REDIRECT ${home}`);
});

it.each([
  [{ to: '/admin' }, '/admin'],
  [{ to: '/learner' }, '/learner'],
])('leads an admin with one LMS to the home they asked for: %j', async (query, home) => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith('admin') });
  await expect(page(query)).rejects.toThrow(`NEXT_REDIRECT ${home}`);
});

it('shows the address only of those with the same name', async () => {
  const two = { ...CEDAR, id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a03', slug: 'cedar-2' };
  answer([{ ...CEDAR, slug: 'cedar' }, two, { ...PINE, slug: 'pine' }]);
  render(await page());
  const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
  expect(rows[0]).toContain('/cedar');
  expect(rows[1]).toContain('/cedar-2');
  expect(rows[2]).toBe('PPine SchoolAdmin');
});

it('holds nobody up when the list does not come, or has nothing to show', async () => {
  const failure = { code: 'unreachable', status: 0, requestId: null } as const;
  vi.mocked(readMyLms).mockResolvedValue({ ok: false, failure });
  await expect(page()).rejects.toThrow('NEXT_REDIRECT /learner');
  vi.mocked(readMyLms).mockClear();
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith() });
  await expect(page()).rejects.toThrow('NEXT_REDIRECT /learner');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  await expect(page()).rejects.toThrow('NEXT_REDIRECT /admin');
  expect(readMyLms).not.toHaveBeenCalled();
});

it.each([
  ['/', '/account/lms/choose'],
  ['/sign-in', '/account/lms/choose'],
  ['/admin', '/account/lms/choose?to=%2Fadmin'],
  ['/learner', '/account/lms/choose?to=%2Flearner'],
  ['/pine', '/pine'],
  ['/admin/people', '/admin/people'],
  ['/admin?tour=1', '/admin?tour=1'],
  ['/invite/a-link/join', '/invite/a-link/join'],
])('after sign-in at %s comes %s', (from, next) => {
  expect(afterSignIn(from)).toBe(next);
});

it('changes nothing on an LMS of one company', () => {
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  expect(afterSignIn('/admin')).toBe('/admin');
});
