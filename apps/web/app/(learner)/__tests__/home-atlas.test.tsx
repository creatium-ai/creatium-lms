import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LearnerThemeId } from '@open-lms/contracts';
import { learningSummary, myCourse } from '../../../test/learning';
import { signedInAs } from '../../../test/me';
import { ITEMS, outline } from '../../../test/outline';
import { renderInTheme } from '../../../test/render';
import { loadBrand } from '../../_api/brand';
import {
  listMyCourses,
  readMyCourse,
  readMyOutline,
  readMyProfile,
  readMySummary,
} from '../../_api/learning';
import { loadMe } from '../../_api/me';
import HomePage from '../learner/(home)/page';

vi.mock('server-only', () => ({}));
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMyOutline: vi.fn(),
  readMyProfile: vi.fn(),
  readMySummary: vi.fn(),
}));

const DOWN = { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } } as const;
const PLAIN = {
  name: null,
  look: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};
const PROFILE = {
  userId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  teams: [],
  skills: [],
  weaknesses: [],
  updatedAt: '2026-12-21T16:48:31.392Z',
};
const BEGUN = myCourse({
  course: { ...myCourse().course, id: 'begun', title: 'Begun' },
  state: 'in_progress',
  itemCounts: { total: 4, completed: 1 },
});

async function show(theme: LearnerThemeId) {
  vi.mocked(loadBrand).mockResolvedValue({ ...PLAIN, theme });
  renderInTheme(await HomePage({}));
}

async function open(theme: LearnerThemeId) {
  await show(theme);
  return within(screen.getByRole('region', { name: 'Active course' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: PROFILE });
  vi.mocked(readMySummary).mockResolvedValue({ ok: true, data: learningSummary() });
  vi.mocked(readMyOutline).mockResolvedValue({ ok: true, data: outline() });
  vi.mocked(listMyCourses).mockResolvedValue({
    ok: true,
    data: { items: [BEGUN], nextCursor: null },
  });
});
afterEach(cleanup);

const ended = { available: false, ended: true, endsAt: '2026-01-14T23:59:59.000Z' };
const unfinished = myCourse({ ...BEGUN, ...ended, countedAs: 'ended' });

it.each(['paper', 'atlas'] as const)(
  '%s keeps the way to past courses when none can open',
  async (theme) => {
    const done = myCourse({ ...ended, state: 'completed', countedAs: 'completed' });
    vi.mocked(listMyCourses).mockResolvedValue({
      ok: true,
      data: { items: [done, unfinished], nextCursor: null },
    });
    await show(theme);
    expect(screen.queryByText('You don’t have any courses yet.')).toBeNull();
    expect(screen.getByRole('link', { name: 'View my courses' }).getAttribute('href')).toBe(
      '/courses',
    );
    expect(readMyOutline).not.toHaveBeenCalled();
    if (theme === 'atlas') {
      fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
      expect(screen.getByRole('link', { name: done.course.title }).getAttribute('href')).toBe(
        `/courses/${done.course.id}`,
      );
    }
  },
);

it.each(['paper', 'atlas', 'studio'] as const)(
  '%s remembers a course that closed before completion',
  async (theme) => {
    vi.mocked(listMyCourses).mockResolvedValue({
      ok: true,
      data: { items: [unfinished], nextCursor: null },
    });
    await show(theme);
    expect(screen.getByText('No courses are open right now.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View my courses' }).getAttribute('href')).toBe(
      '/courses',
    );
    expect(screen.queryByText('No courses yet')).toBeNull();
  },
);

it.each(['atlas', 'studio'] as const)(
  '%s shows a completed offline course without offering to open it',
  async (theme) => {
    const offline = myCourse({ available: false, state: 'completed', countedAs: 'completed' });
    vi.mocked(listMyCourses).mockResolvedValue({
      ok: true,
      data: { items: [offline], nextCursor: null },
    });
    await show(theme);
    if (theme === 'atlas') {
      fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
    }
    expect(screen.getByText(offline.course.title)).toBeTruthy();
    expect(screen.getByText(/no longer available/i)).toBeTruthy();
    expect(screen.queryByRole('link', { name: new RegExp(offline.course.title) })).toBeNull();
  },
);

it('opens on the started course, with the lesson that comes next', async () => {
  const active = await open('atlas');
  expect(active.getByText('1 of 4 lessons')).toBeTruthy();
  const next = active.getByRole('link', { name: /^Next: Price objections/ });
  expect(next.getAttribute('href')).toContain(`/items/${ITEMS.objections}`);
});

it('leads to the page of the course when its lessons could not load', async () => {
  vi.mocked(readMyOutline).mockResolvedValue(DOWN);
  const active = await open('atlas');
  const next = active.getByRole('link', { name: 'Continue Begun' });
  expect(next.getAttribute('href')).toBe('/courses/begun');
});

it('stays without its numbers when only these could not load', async () => {
  vi.mocked(readMySummary).mockResolvedValue(DOWN);
  const active = await open('atlas');
  expect(screen.getAllByRole('img', { name: 'Could not load' })).toHaveLength(4);
  expect(active.getByRole('link', { name: 'Continue Begun' })).toBeTruthy();
});

it.each(['paper', 'studio'] as const)('%s asks for no numbers, as it shows none', async (theme) => {
  await show(theme);
  expect(listMyCourses).toHaveBeenCalled();
  expect(readMySummary).not.toHaveBeenCalled();
});

it('opens a new learner on the course that is first in the row, the one due soonest', async () => {
  const waiting = (id: string, title: string, dueAt: string) =>
    myCourse({ course: { ...myCourse().course, id, title }, state: 'not_started', dueAt });
  const items = [
    waiting('later', 'Later', '2099-01-04T12:00:00.000Z'),
    waiting('sooner', 'Sooner', '2098-12-30T12:00:00.000Z'),
  ];
  vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });
  const active = await open('atlas');
  expect(active.getByRole('heading', { name: 'Sooner' })).toBeTruthy();
});

describe('the course they were in last', () => {
  const begun = (id: string, title: string) => ({
    ...BEGUN,
    enrolmentId: id,
    course: { ...BEGUN.course, id, title },
  });
  const lastIn = (courseId: string, state: 'in_progress' | 'completed' = 'in_progress') => ({
    courseId,
    title: courseId,
    state,
    progress: state === 'completed' ? 1 : 0.2,
    lastActivityAt: '2026-12-20T09:00:00.000Z',
  });

  it('is the one the home opens on, past the courses they have finished', async () => {
    const items = [begun('one', 'One'), begun('two', 'Two')];
    vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });
    const recent = [lastIn('done', 'completed'), lastIn('two'), lastIn('one')];
    vi.mocked(readMySummary).mockResolvedValue({ ok: true, data: learningSummary({ recent }) });
    const active = await open('atlas');
    expect(active.getByRole('heading', { name: 'Two' })).toBeTruthy();
  });

  it('resumes a reopened course with an older API', async () => {
    const recent = [{ ...lastIn('far', 'completed'), added: 1 }, lastIn('one')];
    vi.mocked(readMySummary).mockResolvedValue({ ok: true, data: learningSummary({ recent }) });
    vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: begun('far', 'Far') });
    expect((await open('atlas')).getByRole('heading', { name: 'Far' })).toBeTruthy();
  });

  it('resumes the latest unfinished course even outside the recent list', async () => {
    const data = {
      ...learningSummary({ recent: [lastIn('done', 'completed')] }),
      lastUnfinishedCourseId: 'far',
    };
    vi.mocked(readMySummary).mockResolvedValue({ ok: true, data });
    vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: begun('far', 'Far') });
    expect((await open('atlas')).getByRole('heading', { name: 'Far' })).toBeTruthy();
  });

  it('is read when it is on a later page, and skipped when it no longer opens', async () => {
    const recent = [lastIn('far')];
    vi.mocked(readMySummary).mockResolvedValue({ ok: true, data: learningSummary({ recent }) });
    vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: begun('far', 'Far') });
    expect((await open('atlas')).getByRole('heading', { name: 'Far' })).toBeTruthy();
    cleanup();
    vi.mocked(readMyCourse).mockResolvedValue(DOWN);
    expect((await open('atlas')).getByRole('heading', { name: 'Begun' })).toBeTruthy();
  });
});
