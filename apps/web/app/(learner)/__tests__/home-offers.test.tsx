import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LearnerThemeId } from '@open-lms/contracts';
import { learningSummary, myCourse } from '../../../test/learning';
import { personWith } from '../../../test/me';
import { renderInTheme } from '../../../test/render';
import { fetchCatalog } from '../../_api/course-catalog';
import { listMyCourses, readMyOutline, readMyProfile, readMySummary } from '../../_api/learning';
import { loadMe } from '../../_api/me';
import { THEMES } from '../_themes';
import HomePage from '../learner/(home)/page';

vi.mock('server-only', () => ({}));
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/brand', () => ({ loadBrand: async () => ({ theme }) }));
vi.mock('../../_api/course-catalog', () => ({ fetchCatalog: vi.fn() }));
vi.mock('../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMyOutline: vi.fn(),
  readMyProfile: vi.fn(),
  readMySummary: vi.fn(),
}));

let theme: LearnerThemeId;
const TOLD = /There are courses you can join\./;
const link = () => screen.queryByRole('link', { name: 'See courses' });
const id = '00000000-0000-4000-8000-000000000077';
const course = { id, title: 'Listening', category: null, coverPhoto: null, coverVersion: null };
const offered = (items = [course]) =>
  vi.mocked(fetchCatalog).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });
const own = (items: ReturnType<typeof myCourse>[]) =>
  vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), hasCatalog: true } });
  vi.mocked(readMyProfile).mockResolvedValue({
    ok: true,
    data: {
      userId: id,
      teams: [],
      skills: [],
      weaknesses: [],
      updatedAt: '2026-12-21T16:48:31.392Z',
    },
  });
  vi.mocked(readMySummary).mockResolvedValue({ ok: true, data: learningSummary() });
  vi.mocked(readMyOutline).mockResolvedValue({
    ok: false,
    failure: { code: 'unreachable', status: 0, requestId: null },
  });
  own([]);
  offered();
});
afterEach(cleanup);

describe.each(THEMES)('courses to join on the home of $name', ({ id: look }) => {
  const open = async () => {
    theme = look;
    renderInTheme(await HomePage({}));
  };

  it('are named to someone without a course, with one way to them', async () => {
    await open();
    expect(screen.getByText(TOLD)).toBeTruthy();
    expect(link()?.getAttribute('href')).toBe('/courses');
  });

  it('are not named where there are none, or the list could not load', async () => {
    offered([]);
    await open();
    expect(screen.queryByText(TOLD)).toBeNull();
    expect(link()).toBeNull();
    cleanup();
    vi.mocked(fetchCatalog).mockRejectedValue(new Error('offline'));
    await open();
    expect(screen.queryByText(TOLD)).toBeNull();
  });

  it('are not asked for once the person has a course', async () => {
    own([myCourse()]);
    await open();
    expect(fetchCatalog).not.toHaveBeenCalled();
    expect(link()).toBeNull();
  });
});
