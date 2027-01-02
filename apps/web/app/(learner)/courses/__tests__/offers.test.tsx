import type { MyCourse } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attemptProgress, myCourse } from '../../../../test/learning';
import { personWith, signedInAs } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { enrollInCourse, fetchCatalog } from '../../../_api/course-catalog';
import { listMyCourses, readMyCourse } from '../../../_api/learning';
import { loadMe } from '../../../_api/me';
import CoursesPage from '../(list)/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/my-notes', () => ({ readMyNotes: async () => ({ ok: false }) }));
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/brand', () => ({ loadBrand: async () => ({ theme }) }));
vi.mock('../../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMySummary: vi.fn(async () => ({ ok: false })),
}));
vi.mock('../../../_api/course-catalog', () => ({
  fetchCatalog: vi.fn(),
  enrollInCourse: vi.fn(),
  joinCourseByCode: vi.fn(),
}));

const OWN = 'Fire safety at work';
const OFFER = 'Listening';
const ID = '00000000-0000-4000-8000-000000000077';
const button = 'button';
const empty = 'No courses yet';
const notEnrolled = 'Not enrolled';
let theme: string;
const open = async (look = 'atlas') => {
  theme = look;
  return renderInTheme(await CoursesPage({}));
};
const press = (name: string) => fireEvent.click(screen.getByRole(button, { name }));
const makeActive = `Make active: ${OFFER}`;
const offerLink = () => screen.findByRole('link', { name: new RegExp(OFFER) });
const enrollButton = () => screen.getByRole(button, { name: `Enroll in ${OFFER}` });
const own = (items = [myCourse()]) =>
  vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });

beforeEach(() => {
  resetNavigation('/courses');
  resetRequest();
  own();
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), hasCatalog: true } });
  const course = {
    id: ID,
    title: OFFER,
    category: 'Sales',
    coverPhoto: null,
    coverVersion: null,
  };
  vi.mocked(fetchCatalog)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [course], nextCursor: null } });
});
afterEach(cleanup);

it('lists the courses to enroll in with the person’s own, by picture and name only', async () => {
  await open();
  expect(screen.getByText(OWN)).toBeTruthy();
  expect(enrollButton()).toBeTruthy();
  expect(screen.queryByText(/Sales/)).toBeNull();
});

it('shows the picture the company uploaded, as after enrolling', async () => {
  const id = '00000000-0000-4000-8000-000000000078';
  const coverVersion = '00000000-0000-4000-8000-0000000000c1';
  const texts = { title: OFFER, category: null, coverPhoto: null };
  vi.mocked(fetchCatalog).mockResolvedValue({
    ok: true,
    data: { items: [{ id, ...texts, coverVersion }], nextCursor: null },
  });
  await open();
  const card = enrollButton().closest('li');
  expect(card?.querySelector('img')?.getAttribute('loading')).toBe('lazy');
  expect(card?.querySelector('img')?.getAttribute('src')).toBe(
    `/learner-api/me/courses/${id}/picture?v=${coverVersion}`,
  );
});

it('shows them to someone without a course of their own', async () => {
  own([]);
  await open();
  expect(enrollButton()).toBeTruthy();
  expect(screen.queryByText(empty)).toBeNull();
});

it.each(['paper', 'atlas'])(
  'switches to All and focuses the new active course in %s',
  async (look) => {
    await open(look);
    press(notEnrolled);
    vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status: 'joined' } });
    fireEvent.click(enrollButton());
    const pick = await screen.findByRole(button, { name: makeActive });
    pick.focus();
    fireEvent.click(pick);
    expect(screen.getByRole(button, { name: 'All', pressed: true })).toBeTruthy();
    const link = await offerLink();
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(document.querySelector('ul [data-course] a')).toBe(link);
    press(notEnrolled);
    expect(screen.queryByText(OFFER)).toBeNull();
  },
);

function assigned(over: Partial<MyCourse>) {
  vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status: 'already_enrolled' } });
  vi.mocked(readMyCourse).mockResolvedValue({
    ok: true,
    data: myCourse({
      enrolmentId: '00000000-0000-4000-8000-000000000088',
      course: { ...myCourse().course, id: ID, title: OFFER },
      ...over,
    }),
  });
  fireEvent.click(enrollButton());
}

it.each(['dueAt', 'pathDueAt'])('shows progress and a new %s after enrollment', async (date) => {
  const dueAt = '2099-05-14T23:59:59.000Z';
  await open();
  assigned({ state: 'in_progress', attempt: attemptProgress({ progress: 0.42 }), [date]: dueAt });
  const link = await offerLink();
  const row = link.closest('li');
  expect(readMyCourse).toHaveBeenCalledWith(ID);
  expect(row?.textContent).toContain('In progress');
  expect(row?.textContent).toContain('42%');
  expect(row?.querySelector('time')?.dateTime).toBe(dueAt);
  await waitFor(() => expect(document.activeElement).toBe(link));
  press(makeActive);
  expect(screen.getAllByText(OFFER)).toHaveLength(1);
  expect(document.activeElement?.closest('[aria-current]')?.textContent).toContain('42%');
});

it('shows a prior completion under Finished in Studio', async () => {
  const completedAt = '2025-06-02T12:00:00.000Z';
  await open('studio');
  press(notEnrolled);
  assigned({ state: 'completed', completedAt });
  await offerLink();
  press('To do');
  expect(screen.queryByText(OFFER)).toBeNull();
  press('Finished');
  expect((await offerLink()).querySelector('time')?.dateTime).toBe(completedAt);
});

const unknown = { kind: 'ok', me: { ...personWith(), catalogCheckFailed: true } } as const;

it('reads the offers when the catalog check failed', async () => {
  vi.mocked(loadMe).mockResolvedValue(unknown);
  own([]);
  await open();
  expect(enrollButton()).toBeTruthy();
});

it.each([true, false])('can retry a failed catalog read with own courses: %s', async (hasOwn) => {
  if (!hasOwn) {
    vi.mocked(loadMe).mockResolvedValue(unknown);
    own([]);
    vi.mocked(fetchCatalog).mockRejectedValueOnce(new Error('offline'));
  }
  vi.mocked(fetchCatalog).mockResolvedValue({
    ok: false,
    failure: { code: 'unreachable', status: 0, requestId: null },
  });
  await open();
  expect(Boolean(screen.queryByText(OWN))).toBe(hasOwn);
  expect(screen.queryByText(empty)).toBeNull();
  expect(screen.queryByRole(button, { name: notEnrolled })).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('could not load');
  press('Try again');
  expect(navigation.refresh).toHaveBeenCalledOnce();
});

it('shows the empty page when both lists are empty', async () => {
  own([]);
  vi.mocked(fetchCatalog).mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
  await open();
  expect(screen.getByText(empty)).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('moves the focus to the first course to join once they could be read', async () => {
  vi.mocked(fetchCatalog).mockResolvedValueOnce({
    ok: false,
    failure: { code: 'unreachable', status: 0, requestId: null },
  });
  const { rerender } = await open();
  screen.getByRole(button, { name: 'Try again' }).focus();
  rerender(await CoursesPage({}));
  await waitFor(() => expect(document.activeElement).toBe(enrollButton()));
});

it('asks for none where the company offers none', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  await open();
  expect(fetchCatalog).not.toHaveBeenCalled();
  expect(screen.queryByRole(button, { name: notEnrolled })).toBeNull();
});

it('asks for a code only where the list says so', async () => {
  const texts = { title: OFFER, category: null };
  const course = { id: ID, ...texts, coverPhoto: null, coverVersion: null };
  await open();
  expect(screen.queryByRole(button, { name: 'I have a code' })).toBeNull();
  cleanup();
  const items = [{ ...course, needsCode: true as const }];
  vi.mocked(fetchCatalog).mockResolvedValue({
    ok: true,
    data: { items, nextCursor: null, hasCodes: true },
  });
  await open();
  expect(screen.getByRole(button, { name: 'I have a code' })).toBeTruthy();
  expect(screen.getByRole(button, { name: `Join with a code: ${OFFER}` })).toBeTruthy();
  expect(screen.queryByRole(button, { name: `Enroll in ${OFFER}` })).toBeNull();
});
