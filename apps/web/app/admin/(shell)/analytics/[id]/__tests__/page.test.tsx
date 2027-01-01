import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner, COURSE_ID } from '../../../../../../test/courses';
import { managerOfATeam, personWith } from '../../../../../../test/me';
import { renderInTheme } from '../../../../../../test/render';
import { fetchCourseLearners, fetchLessonReport } from '../../../../../_api/courses';
import { fetchHandIns } from '../../../../../_api/hand-ins';
import { fetchSessions } from '../../../../../_api/sessions';
import { loadMe, type Me } from '../../../../../_api/me';
import page from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/analytics',
}));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/hand-ins', () => ({ fetchHandIns: vi.fn(), reviewHandIn: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({
  fetchCourseLearners: vi.fn(),
  fetchLessonReport: vi.fn(),
  fetchReportCourses: vi.fn(),
}));
vi.mock('../../../../../_api/sessions', () => ({ fetchSessions: vi.fn() }));

type Answer = Awaited<ReturnType<typeof fetchCourseLearners>>;
const answer = (result: Answer) => vi.mocked(fetchCourseLearners).mockResolvedValue(result);

async function open(me: Me) {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  renderInTheme(await page({ params: Promise.resolve({ id: COURSE_ID }) }));
}

beforeEach(() => {
  vi.mocked(fetchCourseLearners).mockReset();
  const data = { lessons: [], canPlan: false, canSeePeople: true, canMark: true };
  vi.mocked(fetchSessions).mockReset().mockResolvedValue({ ok: true, data });
  vi.mocked(fetchLessonReport).mockReset().mockResolvedValue({ items: [] });
  answer({ ok: true, data: { items: [aLearner()], nextCursor: null } });
  const none = { items: [], nextCursor: null, assignments: 0 };
  vi.mocked(fetchHandIns).mockResolvedValue({ ok: true, data: none });
});
afterEach(cleanup);

describe('classroom sessions', () => {
  it('are there for a course that has one, and can be read again when they did not load', async () => {
    await open(managerOfATeam());
    expect(screen.queryByText('Classroom sessions')).toBeNull();
    cleanup();
    const lesson = { id: COURSE_ID, title: 'Meet the trainer', signedUp: 0, coming: [], past: [] };
    const data = { lessons: [lesson], canPlan: false, canSeePeople: true, canMark: true };
    vi.mocked(fetchSessions).mockResolvedValue({ ok: true, data });
    await open(managerOfATeam());
    expect(screen.getByText('Meet the trainer')).toBeTruthy();
    cleanup();
    vi.mocked(fetchSessions).mockResolvedValue({ ok: false, kind: 'error', requestId: null });
    await open(managerOfATeam());
    expect(screen.getByText('The dates could not be loaded.')).toBeTruthy();
  });
});

describe('completion by lesson', () => {
  const toggle = () => screen.getByRole('button', { name: 'Completion by lesson' });

  it('opens by keyboard with the lesson counts in course order', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchLessonReport).mockResolvedValue({
      items: [
        { id: 'a', moduleTitle: 'Basics', title: 'Welcome', started: 7, finished: 6 },
        { id: 'b', moduleTitle: 'Practice', title: 'Review', started: 5, finished: 2 },
        { id: 'c', moduleTitle: 'Untitled', title: 'More', started: 1, finished: 0 },
      ],
    });
    await open(managerOfATeam());
    expect(fetchLessonReport).toHaveBeenCalledWith(COURSE_ID, { status: 'all' });
    toggle().focus();
    await user.keyboard('{Enter}');
    const table = await screen.findByRole('table', { name: 'Completion by lesson' });
    await within(table).findByText('Welcome');
    const rows = within(table).getAllByRole('row');
    expect(
      rows.map((row) => Array.from(row.querySelectorAll('th,td'), (cell) => cell.textContent)),
    ).toEqual([
      ['Lesson', 'Started', 'Finished'],
      ['BasicsWelcome', '7', '6'],
      ['PracticeReview', '5', '2'],
      // The report has no place for a module, so one without a name is not named.
      ['More', '1', '0'],
    ]);
    await user.keyboard(' ');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('leads from a poll to its results, and from no other lesson anywhere', async () => {
    vi.mocked(fetchLessonReport).mockResolvedValue({
      items: [
        { id: 'a', moduleTitle: null, title: 'Your say', started: 7, finished: 6, poll: true },
        { id: 'b', moduleTitle: null, title: 'Review', started: 5, finished: 2 },
      ],
    });
    await open(managerOfATeam());
    await userEvent.click(toggle());
    const table = await screen.findByRole('table', { name: 'Completion by lesson' });
    await within(table).findByText('Your say');
    expect(
      within(table)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([['Your say', `/admin/analytics/${COURSE_ID}/polls/a`]]);
  });

  it('shows an empty course', async () => {
    await open(personWith('manager'));
    await userEvent.click(toggle());
    expect(await screen.findByText('This course has no lessons.')).toBeTruthy();
  });

  it('keeps the people visible when the lesson report fails', async () => {
    vi.mocked(fetchLessonReport).mockResolvedValue(null);
    await open(personWith('manager'));
    await userEvent.click(toggle());
    expect(await screen.findByText('Could not load lesson counts.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(screen.getByText('Everyone enrolled, now or before.')).toBeTruthy();
  });
});

describe('the learners of one course', () => {
  it('are those of their teams for a manager of some teams, who may change nothing', async () => {
    await open(managerOfATeam());
    expect(
      screen.getByText('How far each person in the teams you manage is in this course.'),
    ).toBeTruthy();
    expect(screen.getByText('People of your teams who are enrolled, now or before.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Remove|Enroll|Change)/ })).toBeNull();
  });

  it('are everyone for a manager across the organization', async () => {
    await open(personWith('manager'));
    expect(screen.getByText('How far each person is in this course.')).toBeTruthy();
    expect(screen.getByText('Everyone enrolled, now or before.')).toBeTruthy();
    expect(screen.queryByText(/your teams/)).toBeNull();
  });

  it.each([
    ['a creator', personWith('author')],
    ['a person with no role', personWith()],
  ])('stay closed to %s, and are not asked for', async (_who, me) => {
    await open(me);
    expect(screen.queryByText('How far each person is in this course.')).toBeNull();
    expect(fetchCourseLearners).not.toHaveBeenCalled();
    expect(fetchLessonReport).not.toHaveBeenCalled();
  });

  it('are not there for a course nobody in their teams has', async () => {
    answer({ ok: false, kind: 'not_found' });
    await open(managerOfATeam());
    expect(fetchLessonReport).not.toHaveBeenCalled();
    expect(screen.queryByText('Grace Mbeki')).toBeNull();
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe(
      '/admin/analytics',
    );
  });
});
