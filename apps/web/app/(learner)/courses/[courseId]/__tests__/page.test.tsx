import { cleanup, screen, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID, linkCourse, myCourse } from '../../../../../test/learning';
import { signedInAs } from '../../../../../test/me';
import { resetRequest } from '../../../../../test/next-headers';
import { resetNavigation } from '../../../../../test/next-navigation';
import { ITEMS, only, outline } from '../../../../../test/outline';
import { renderInTheme } from '../../../../../test/render';
import type { ApiFailure } from '../../../../_api/call';
import { launchCourse, readMyCourse, readMyOutline } from '../../../../_api/learning';
import { loadMe } from '../../../../_api/me';
import { courseElsewhere } from '../../../../_lms/course-elsewhere';
import { latestNews } from '../../../_announcements/latest';
import { loadMyGrades } from '../../../_grades/load';
import { themeFrom } from '../../../_themes';
import { currentTheme } from '../../../_themes/current';
import CoursePage, { generateMetadata } from '../(course)/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../../test/next-headers')).headersMock);
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_grades/load', () => ({ loadMyGrades: vi.fn() }));
vi.mock('../../../_themes/current', () => ({ currentTheme: vi.fn() }));
vi.mock('../../../../_lms/course-elsewhere', () => ({ courseElsewhere: vi.fn() }));
vi.mock('../../../_announcements/latest', () => ({ latestNews: vi.fn() }));
vi.mock('../../../../_api/learning', () => ({
  readMyCourse: vi.fn(),
  readMyOutline: vi.fn(),
  launchCourse: vi.fn(),
}));

const NEWS = {
  courseId: COURSE_ID,
  newest: {
    id: 'a11a11a1-0000-4000-8000-000000000001',
    title: 'New lesson',
    text: 'It is after the second one.',
    createdAt: '2026-12-14T09:00:00.000Z',
  },
  hasOlder: false,
};
const props = (courseId = COURSE_ID, query: Record<string, string> = {}) => ({
  params: Promise.resolve({ courseId }),
  searchParams: Promise.resolve(query),
});
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const fail = (failure: Partial<ApiFailure>) =>
  vi.mocked(readMyCourse).mockResolvedValue({
    ok: false,
    failure: { code: 'internal', status: 500, requestId: null, ...failure },
  });
const open = async (...args: Parameters<typeof props>) =>
  renderInTheme(await CoursePage(props(...args)));

beforeEach(() => {
  resetNavigation(`/courses/${COURSE_ID}`);
  resetRequest();
  vi.mocked(currentTheme).mockResolvedValue(themeFrom('atlas'));
  vi.mocked(loadMyGrades).mockReset().mockResolvedValue(null);
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs());
  vi.mocked(courseElsewhere).mockReset().mockResolvedValue(null);
  vi.mocked(launchCourse).mockReset();
  vi.mocked(latestNews).mockReset().mockResolvedValue(null);
  vi.mocked(readMyOutline).mockReset();
  vi.mocked(readMyCourse).mockReset().mockResolvedValue({ ok: true, data: myCourse() });
});
afterEach(cleanup);

describe('the course page', () => {
  it.each(['paper', 'atlas'])('keeps grades below the course in %s', async (theme) => {
    vi.mocked(currentTheme).mockResolvedValue(themeFrom(theme));
    vi.mocked(loadMyGrades).mockResolvedValue(<section aria-label="Grades">85%</section>);
    await open();
    const grades = screen.getByRole('region', { name: 'Grades' });
    expect(grades.previousElementSibling?.querySelector('h1')).toBeTruthy();
  });

  it('leaves the Studio lesson alone if grades are unavailable', async () => {
    vi.mocked(currentTheme).mockResolvedValue(themeFrom('studio'));
    await open();
    expect(screen.getByRole('heading', { level: 1 }).closest('[data-lesson]')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Grades' })).toBeNull();
  });

  it('is headed by the course title', async () => {
    await open();
    expect(heading()).toBe('Fire safety at work');
  });

  it('shows no announcement of a course that is refused', async () => {
    vi.mocked(latestNews).mockResolvedValue(NEWS);
    fail({ code: 'not_enrolled', status: 403 });
    await open();
    expect(screen.queryByText('New lesson')).toBeNull();
  });

  it('reads the course by the id in the address', async () => {
    await open();
    expect(readMyCourse).toHaveBeenCalledWith(COURSE_ID);
  });

  it('launches nothing while it is drawn: a visit alone starts and completes nothing', async () => {
    vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: linkCourse('on_open') });
    await open();
    expect(launchCourse).not.toHaveBeenCalled();
  });

  it('reads no course before it knows who is signed in', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
    await open();
    expect(heading()).toBe('You are signed out');
    expect(readMyCourse).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<ApiFailure>, string]>([
    ['there is no such course', { code: 'not_found', status: 404 }, 'This course does not exist'],
    [
      'the learner is not enrolled',
      { code: 'not_enrolled', status: 403 },
      'You are not enrolled in this course',
    ],
    [
      'the course is offline',
      { code: 'course_not_published', status: 409 },
      'This course is not available right now',
    ],
    ['the sign-in ended', { code: 'unauthenticated', status: 401 }, 'You are signed out'],
    [
      'the account was turned off',
      { code: 'deactivated', status: 403 },
      'Your account is turned off',
    ],
    [
      'the person is not on the list',
      { code: 'not_registered', status: 403 },
      'You are not on the list yet',
    ],
    [
      'the email is not confirmed',
      { code: 'email_not_verified', status: 403 },
      'Confirm your email address first',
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
    [
      'the API refuses for another reason',
      { code: 'forbidden', status: 403 },
      'Something went wrong',
    ],
    ['the API fails', { code: 'internal', status: 500 }, 'Something went wrong'],
    ['the answer makes no sense', { code: 'unexpected', status: 200 }, 'Something went wrong'],
  ])('says why when %s', async (_name, failure, title) => {
    fail(failure);
    await open();
    expect(heading()).toBe(title);
  });

  it('goes on to the other LMS of the person that has the course', async () => {
    const elsewhere = `/account/lms/open?address=pine&course=${COURSE_ID}`;
    vi.mocked(courseElsewhere).mockResolvedValue(elsewhere);
    fail({ code: 'not_found', status: 404 });
    await expect(open()).rejects.toThrow(`NEXT_REDIRECT ${elsewhere}`);
  });

  it('looks nowhere else for a course that is here, or one refused for another reason', async () => {
    await open();
    fail({ code: 'not_enrolled', status: 403 });
    await open();
    expect(courseElsewhere).not.toHaveBeenCalled();
  });

  it('offers the way back to My courses from a course that cannot be shown', async () => {
    fail({ code: 'not_enrolled', status: 403 });
    await open();
    expect(screen.getByRole('link', { name: /Back to My courses/ }).getAttribute('href')).toBe(
      '/courses',
    );
  });

  it('says the page did not open when the new tab was sent back here', async () => {
    vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: linkCourse('on_open') });
    await open(COURSE_ID, { open: 'failed' });
    expect(screen.getByText(/The page could not be opened/)).toBeTruthy();
  });
});

describe('a course made of modules', () => {
  it.each([
    ['whole course', null, true],
    ['one lesson', only(ITEMS.pricing), true],
    ['several lessons', outline(), false],
  ] as const)('keeps grades on the visible Studio surface for a %s', async (_, data, framed) => {
    if (data) {
      holds(data);
    }
    vi.mocked(currentTheme).mockResolvedValue(themeFrom('studio'));
    vi.mocked(loadMyGrades).mockResolvedValue(<section aria-label="Grades">85%</section>);
    await open();
    const grades = screen.getByRole('region', { name: 'Grades' });
    expect(Boolean(grades.closest('[data-lesson]'))).toBe(framed);
    expect(loadMyGrades).toHaveBeenCalledTimes(1);
  });

  const holds = (data: ReturnType<typeof outline>) => {
    const course = {
      ...myCourse().course,
      title: data.title,
      description: 'About selling.',
      kind: null,
      durationSeconds: null,
      completion: null,
    };
    const itemCounts = {
      total: data.modules.flatMap(({ items }) => items).length,
      completed: 0,
    };
    vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: myCourse({ course, itemCounts }) });
    vi.mocked(readMyOutline).mockResolvedValue({ ok: true, data });
  };

  it('shows its modules, and starts with the first item still to do', async () => {
    holds(outline());
    await open();
    expect(heading()).toBe('Sales onboarding');
    fireEvent.click(screen.getByRole('button', { name: /^The basics/ }));
    expect(screen.getByRole('link', { name: 'Start Price objections' }).getAttribute('href')).toBe(
      `/courses/${COURSE_ID}/items/${ITEMS.objections}`,
    );
  });

  it.each([
    ['one lesson', only(ITEMS.pricing)],
    ['several lessons', outline()],
  ])('shows the newest announcement over a course of %s', async (_name, whole) => {
    holds(whole);
    vi.mocked(latestNews).mockResolvedValue(NEWS);
    await open();
    expect(latestNews).toHaveBeenCalledWith(COURSE_ID);
    expect(screen.getByRole('region', { name: 'Announcement' }).textContent).toContain(
      'New lesson',
    );
  });

  it('opens a course of one item as that item', async () => {
    holds(only(ITEMS.pricing));
    await open();
    expect(heading()).toBe('Sales onboarding');
    expect(screen.getByText('About selling.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Open the page/ })).toBeTruthy();
    expect(screen.getByText('Curriculum')).toBeTruthy();
    expect(screen.getByText('Not started')).toBeTruthy();
  });

  it('says why when its modules cannot be read', async () => {
    holds(outline());
    vi.mocked(readMyOutline).mockResolvedValue({
      ok: false,
      failure: { code: 'internal', status: 500, requestId: null },
    });
    await open();
    expect(heading()).toBe('Something went wrong');
  });

  it('is not asked for its modules when it is a course from before', async () => {
    await open();
    expect(readMyOutline).not.toHaveBeenCalled();
  });
});

describe('the browser tab of a course page', () => {
  it('names the course', async () => {
    expect(await generateMetadata(props())).toEqual({ title: 'Fire safety at work · Your LMS' });
  });

  it('does not name a course the person cannot see', async () => {
    fail({ code: 'not_enrolled', status: 403 });
    expect(await generateMetadata(props())).toEqual({ title: 'Course · Your LMS' });
  });
});
