import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { personWith, signedInAs } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { fetchCatalog } from '../../../_api/course-catalog';
import { listMyCourses } from '../../../_api/learning';
import { loadMe } from '../../../_api/me';
import CoursesPage from '../(list)/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMySummary: vi.fn(async () => ({ ok: false })),
}));
vi.mock('../../../_api/course-catalog', () => ({ fetchCatalog: vi.fn(), enrollInCourse: vi.fn() }));

const OWN = 'Fire safety at work';
const OFFER = 'Listening';
const open = async () => renderInTheme(await CoursesPage({}));
const offers = () => screen.queryAllByRole('button', { name: `Enroll in ${OFFER}` });
const own = (items = [myCourse()]) =>
  vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });

beforeEach(() => {
  resetNavigation('/courses');
  resetRequest();
  own();
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), hasCatalog: true } });
  const course = {
    id: '00000000-0000-4000-8000-000000000077',
    title: OFFER,
    description: 'Hear what customers mean.',
    category: 'Sales',
    coverPhoto: null,
    coverVersion: null,
  };
  vi.mocked(fetchCatalog)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { available: true, courses: [course] } });
});
afterEach(cleanup);

it('lists the courses to enroll in with the person’s own, by picture and name only', async () => {
  await open();
  expect(screen.getByText(OWN)).toBeTruthy();
  expect(offers()).toHaveLength(1);
  expect(screen.queryByText(/Hear what|Sales/)).toBeNull();
});

it('shows the picture the company uploaded, as after enrolling', async () => {
  const id = '00000000-0000-4000-8000-000000000078';
  const coverVersion = '00000000-0000-4000-8000-0000000000c1';
  const texts = { title: OFFER, description: null, category: null, coverPhoto: null };
  vi.mocked(fetchCatalog).mockResolvedValue({
    ok: true,
    data: { available: true, courses: [{ id, ...texts, coverVersion }] },
  });
  await open();
  const card = offers()[0].closest('li');
  expect(card?.querySelector('img')?.getAttribute('src')).toBe(
    `/learner-api/me/courses/${id}/picture?v=${coverVersion}`,
  );
});

it('shows them to someone without a course of their own', async () => {
  own([]);
  await open();
  expect(offers()).toHaveLength(1);
  expect(screen.queryByText('No courses yet')).toBeNull();
});

it('shows the person’s own courses when the others could not be read', async () => {
  vi.mocked(fetchCatalog).mockResolvedValue({
    ok: false,
    failure: { code: 'unreachable', status: 0, requestId: null },
  });
  await open();
  expect(screen.getByText(OWN)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Not enrolled' })).toBeNull();
});

it('asks for none where the company offers none', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  await open();
  expect(fetchCatalog).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Not enrolled' })).toBeNull();
});
