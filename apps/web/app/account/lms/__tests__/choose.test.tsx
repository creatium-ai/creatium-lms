import type { MyLms } from '@open-lms/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { loadMe } from '../../../_api/me';
import { readMyLms } from '../../../_api/my-lms';
import { afterSignIn } from '../../../_lms/after-sign-in';
import ChoosePage from '../choose/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/my-lms', () => ({ readMyLms: vi.fn() }));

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
const CEDAR = lms('a', 'Cedar Health');
const PINE = lms('b', 'Pine School', { roles: ['admin'], open: true });
const answer = (items: MyLms[], canCreate = false) =>
  vi.mocked(readMyLms).mockResolvedValue({ ok: true, data: { items, canCreate } });
const page = (query = {}) => ChoosePage({ searchParams: Promise.resolve(query) });

beforeEach(() => {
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
  answer([CEDAR, PINE]);
  render(await page());
  expect(screen.getByRole('heading', { name: 'Choose your LMS' })).toBeTruthy();
  const rows = screen.getAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual(['PPine SchoolAdmin', 'CCedar HealthLearner']);
  expect(rows[0]?.querySelector('a')?.getAttribute('href')).toBe('/account/lms/open?id=b');
  expect(screen.queryByRole('link', { name: 'New LMS' })).toBeNull();
});

it('offers a new one to those who may make it', async () => {
  answer([CEDAR, PINE], true);
  render(await page());
  expect(screen.getByRole('link', { name: 'New LMS' }).getAttribute('href')).toBe(
    '/account/lms/new',
  );
});

it.each([
  [{}, '/learner'],
  [{ to: '/admin' }, '/admin'],
  [{ to: 'https://evil.example' }, '/learner'],
  [{ to: '/account/lms/open?id=a' }, '/learner'],
])('leads someone with one LMS straight on: %j', async (query, home) => {
  answer([PINE]);
  await expect(page(query)).rejects.toThrow(`NEXT_REDIRECT ${home}`);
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
