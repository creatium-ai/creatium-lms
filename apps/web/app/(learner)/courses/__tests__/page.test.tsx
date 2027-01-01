import { LEARNER_THEMES, type LearnerThemeId } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { learningSummary, myCourse } from '../../../../test/learning';
import { signedInAs } from '../../../../test/me';
import { learnerNote } from '../../../../test/notes';
import { resetRequest } from '../../../../test/next-headers';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import type { ApiFailure } from '../../../_api/call';
import { listMyCourses, readMyCourse, readMySummary } from '../../../_api/learning';
import { loadMe } from '../../../_api/me';
import { loadBrand } from '../../../_api/brand';
import { readMyNotes } from '../../../_api/my-notes';
import { listMyPaths } from '../../../_api/my-paths';
import { GET as more } from '../../../learner-api/me/courses/route';
import CoursesPage, { generateMetadata } from '../(list)/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMySummary: vi.fn(),
}));
vi.mock('../../../_api/brand', () => ({ loadBrand: vi.fn() }));
vi.mock('../../../_api/my-notes', () => ({ readMyNotes: vi.fn() }));
vi.mock('../../../_api/my-paths', () => ({ listMyPaths: vi.fn(), readMyPath: vi.fn() }));

const OWN = 'Fire safety at work';
const LAST = 'Begun last';
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const fail = (failure: Partial<ApiFailure>) =>
  vi.mocked(listMyCourses).mockResolvedValue({
    ok: false,
    failure: { code: 'internal', status: 500, requestId: null, ...failure },
  });
const useTheme = (theme: LearnerThemeId) => {
  const none = {
    name: null,
    look: null,
    logo: null,
    background: null,
    signIn: null,
    icon: null,
    adminHome: null,
  };
  vi.mocked(loadBrand).mockResolvedValue({ ...none, theme });
};
const open = async () => renderInTheme(await CoursesPage({}));

beforeEach(() => {
  resetNavigation('/courses');
  resetRequest();
  useTheme('paper');
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs());
  vi.mocked(listMyCourses)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [myCourse()], nextCursor: 'more' } });
  vi.mocked(readMySummary).mockReset().mockResolvedValue({ ok: true, data: learningSummary() });
  vi.mocked(listMyPaths).mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
  vi.mocked(readMyNotes)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [] } });
});
afterEach(cleanup);

describe('the My courses page', () => {
  it('lists the first page of the person’s courses', async () => {
    await open();
    expect(heading()).toBe('My courses');
    expect(screen.getByText(OWN)).toBeTruthy();
  });

  it('has the course they were in last as the active one in Atlas, as its home', async () => {
    useTheme('atlas');
    const { course } = myCourse();
    const begun = (n: number, title: string) =>
      myCourse({
        enrolmentId: `00000000-0000-4000-8000-00000000003${n}`,
        course: { ...course, id: `00000000-0000-4000-8000-00000000004${n}`, title },
        state: 'in_progress',
      });
    const items = [begun(1, 'Begun first'), begun(2, LAST)];
    vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: null } });
    const recent = [
      {
        courseId: items[1]!.course.id,
        title: LAST,
        state: 'in_progress' as const,
        progress: 0.2,
        lastActivityAt: '2026-12-20T09:00:00.000Z',
      },
    ];
    vi.mocked(readMySummary).mockResolvedValue({ ok: true, data: learningSummary({ recent }) });
    await open();
    const active = document.querySelector('[data-course][aria-current="true"]');
    expect(active?.textContent).toContain(LAST);
  });
});

describe('course pages and saved choices', () => {
  it('asks for no numbers in Paper', async () => {
    await open();
    expect(readMySummary).not.toHaveBeenCalled();
  });

  it('includes path dates on the first page and when showing more', async () => {
    await open();
    expect(listMyCourses).toHaveBeenCalledTimes(1);
    expect(listMyCourses).toHaveBeenCalledWith(undefined, undefined, true);
    const request = new Request('https://learn.test/learner-api/me/courses?cursor=next');
    await more(request, { params: Promise.resolve({}) });
    expect(listMyCourses).toHaveBeenLastCalledWith('next', undefined, true);
  });

  it.each(LEARNER_THEMES)(
    'keeps a course from a later page the active one after a reload, in %s',
    async (theme) => {
      useTheme(theme);
      const { course } = myCourse();
      const id = '00000000-0000-4000-8000-000000000026';
      const later = { ...myCourse(), enrolmentId: id, course: { ...course, id, title: 'Toolbox' } };
      vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: later });
      const searchParams = Promise.resolve({ course: id });
      renderInTheme(await CoursesPage({ searchParams }));
      const active = document.querySelector('[data-course][aria-current="true"]');
      const shown = active ?? screen.getByRole('region', { name: 'Active course' });
      expect(shown.textContent).toContain('Toolbox');
      expect(screen.getByText(OWN)).toBeTruthy();
    },
  );

  it('asks for no learning paths: whoever has one sees its courses', async () => {
    await open();
    expect(listMyPaths).not.toHaveBeenCalled();
  });
});

describe('the way to the notes', () => {
  const link = () => screen.queryByRole('link', { name: 'My notes' });

  it('is beside the name of the page in Paper, and asks for no notes', async () => {
    await open();
    expect(link()?.getAttribute('href')).toBe('/learner/notes');
    expect(readMyNotes).not.toHaveBeenCalled();
  });

  it.each(LEARNER_THEMES)(
    'is there in %s for whoever lost all courses but wrote',
    async (theme) => {
      useTheme(theme);
      vi.mocked(listMyCourses).mockResolvedValue({
        ok: true,
        data: { items: [], nextCursor: null },
      });
      await open();
      expect(link()).toBeNull();
      cleanup();
      vi.mocked(readMyNotes).mockResolvedValue({ ok: true, data: { items: [learnerNote()] } });
      await open();
      expect(link()).toBeTruthy();
    },
  );
});

describe('when the course list cannot load', () => {
  it('asks for no courses before it knows who is signed in', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
    await open();
    expect(heading()).toBe('You are signed out');
    expect(listMyCourses).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<ApiFailure>, string]>([
    [
      'the sign-in ended in between',
      { code: 'unauthenticated', status: 401 },
      'You are signed out',
    ],
    [
      'the account was turned off',
      { code: 'deactivated', status: 403 },
      'Your account is turned off',
    ],
    [
      'the sign-in server is down',
      { code: 'auth_unavailable', status: 503 },
      'The sign-in server is not answering',
    ],
    [
      'the API cannot be reached',
      { code: 'unreachable', status: 0 },
      'We could not reach the server',
    ],
    ['the API fails', { code: 'internal', status: 500 }, 'Something went wrong'],
    ['the answer makes no sense', { code: 'unexpected', status: 200 }, 'Something went wrong'],
  ])('says why when %s', async (_name, failure, title) => {
    fail(failure);
    await open();
    expect(heading()).toBe(title);
    expect(screen.queryByText(OWN)).toBeNull();
  });
});

describe('course page details', () => {
  it('shows the reference of a failure so support can find it', async () => {
    fail({ requestId: 'req-42' });
    await open();
    expect(screen.getByText('req-42')).toBeTruthy();
  });

  it('is named in the browser tab', async () => {
    expect(await generateMetadata({})).toEqual({ title: 'My courses · Your LMS' });
  });
});
