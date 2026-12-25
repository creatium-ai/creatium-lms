import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { managerOfATeam, personWith } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { fetchReportCourses } from '../../../_api/courses';
import { loadMe, type Me } from '../../../_api/me';
import AdminShellLayout from '../layout';
import Home from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/courses', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../../_api/courses')),
  fetchReportCourses: vi.fn(),
}));

const RESULTS = 'How learning is going';
const COURSE = {
  id: 'bbbbbbbb-0000-4000-8000-000000000001',
  title: 'Price talk',
  published: true,
  coverPhoto: null,
  coverVersion: null,
  learners: 4,
  completed: 3,
};
const answerWith = (...items: (typeof COURSE)[]) =>
  vi.mocked(fetchReportCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });

async function open(me: Me): Promise<void> {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  const page = await Home();
  await act(async () => {
    renderInTheme(await AdminShellLayout({ children: page }));
  });
}
const analytics = () =>
  within(screen.getByRole('navigation', { name: 'Admin' })).queryByRole('link', {
    name: 'Analytics',
  });

beforeEach(() => {
  resetNavigation();
  resetRequest();
  vi.mocked(fetchReportCourses)
    .mockReset()
    .mockResolvedValue({ ok: false, kind: 'unavailable', reason: 'network' });
});
afterEach(cleanup);

describe('how learning is going, on Home', () => {
  it('is there for a manager of the whole organisation', async () => {
    await open(personWith('manager'));
    expect(analytics()).toBeTruthy();
    expect(screen.getByRole('region', { name: RESULTS })).toBeTruthy();
  });

  it('has the courses of their people for a manager of one team', async () => {
    answerWith(COURSE);
    await open(managerOfATeam());
    expect(analytics()).toBeTruthy();
    const results = within(screen.getByRole('region', { name: RESULTS }));
    const course = results.getByRole('link', { name: /^Price talk .*4\slearners • 75%\sdone$/ });
    expect(course.getAttribute('href')).toBe(`/admin/analytics/${COURSE.id}?course=Price+talk`);
    expect(results.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe(
      '/admin/analytics?show=courses',
    );
  });

  it('tells a manager of one team what fills it while none of their people are enrolled', async () => {
    answerWith();
    await open(managerOfATeam());
    expect(
      screen.getByText('Courses show here once someone in your teams is enrolled.'),
    ).toBeTruthy();
  });

  it('is left out for a person who may not read how learning is going', async () => {
    const [held] = managerOfATeam().unitRoles!;
    await open({ ...managerOfATeam(), unitRoles: [{ ...held!, permissions: ['people.read'] }] });
    expect(screen.queryByRole('region', { name: RESULTS })).toBeNull();
    expect(fetchReportCourses).not.toHaveBeenCalled();
  });
});
