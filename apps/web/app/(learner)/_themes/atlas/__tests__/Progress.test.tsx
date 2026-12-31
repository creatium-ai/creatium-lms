import type { MyLearningSummary, MyRecentCourse } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { learningSummary } from '../../../../../test/learning';
import { renderInTheme } from '../../../../../test/render';
import { totalsOf } from '../../../_learning/totals';
import { Analytics } from '../parts';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const recently = (courseId: string, over: Partial<MyRecentCourse> = {}): MyRecentCourse => ({
  courseId,
  title: 'Fire safety',
  state: 'completed',
  progress: 1,
  lastActivityAt: '2026-12-10T09:00:00.000Z',
  ...over,
});
const FULL: Partial<MyLearningSummary> = {
  courses: { total: 5, notStarted: 1, inProgress: 1, completed: 3 },
  timeSpentSeconds: 24_000,
  months: learningSummary().months.with(-1, { month: '2026-12', completed: 3 }),
  recent: [recently('a'), recently('b', { state: 'in_progress', progress: 0.4 })],
};
const show = (over: Partial<MyLearningSummary> = {}) =>
  renderInTheme(
    <Analytics
      learning={{ courses: totalsOf(learningSummary({ ...FULL, ...over })), skills: [] }}
    />,
  );
const numbers = () =>
  screen
    .getAllByRole('term')
    .map((term) => `${term.textContent} ${term.nextElementSibling?.textContent}`);

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00.000Z'), toFake: ['Date'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows the numbers, the months and the recent courses, in the words of the home', () => {
  show();
  expect(screen.getByRole('heading', { level: 1, name: 'Progress' })).toBeTruthy();
  expect(numbers()).toEqual(['Completed 3', 'In progress 1', 'Not started 1', 'Time spent 6h 40m']);
  const chart = within(screen.getByText('Courses completed each month').parentElement!);
  expect(chart.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    '0Jul',
    '0Aug',
    '0Sep',
    '0Oct',
    '0Nov',
    '3Dec',
  ]);
  const recent = within(screen.getByText('Recent courses').parentElement!);
  expect(recent.getByText('Completed')).toBeTruthy();
  expect(recent.getByText('40%')).toBeTruthy();
});

it('counts a completed course with new lessons as in progress again', () => {
  show({ reopened: 1, recent: [recently('a', { added: 3 })] });
  expect(numbers().slice(0, 2)).toEqual(['Completed 2', 'In progress 2']);
  const recent = within(screen.getByText('Recent courses').parentElement!);
  expect(recent.getByText('3 required lessons left')).toBeTruthy();
  expect(recent.queryByText('Completed')).toBeNull();
});

it('keeps the month of a completed course when that course has new lessons', () => {
  show({ courses: { total: 1, notStarted: 0, inProgress: 0, completed: 1 }, reopened: 1 });
  expect(numbers()[0]).toBe('Completed 0');
  expect(screen.queryByText('Finish a course to see it here.')).toBeNull();
});

it('has no place for the time or the skills when there are none', () => {
  show({ timeSpentSeconds: 0 });
  expect(numbers()).toEqual(['Completed 3', 'In progress 1', 'Not started 1']);
  expect(screen.queryByRole('group', { name: 'Show' })).toBeNull();
});

it('says so before anything was opened, and before there is a course', () => {
  const { months } = learningSummary();
  const courses = { total: 1, notStarted: 1, inProgress: 0, completed: 0 };
  show({ courses, months, recent: [] });
  expect(screen.getByText('Finish a course to see it here.')).toBeTruthy();
  expect(screen.getByText('Courses you open show here.')).toBeTruthy();
  cleanup();
  show({ courses: { total: 0, notStarted: 0, inProgress: 0, completed: 0 } });
  expect(screen.getByText('No courses yet')).toBeTruthy();
});

it('says there are no courses only when there are none, not when all of them closed', () => {
  const closed = { total: 2, notStarted: 0, inProgress: 0, completed: 0, ended: 2 };
  show({ courses: closed, recent: [] });
  expect(screen.queryByText('No courses yet')).toBeNull();
  expect(numbers()).toContain('In progress 0');
  cleanup();
  show({ courses: { total: 0, notStarted: 0, inProgress: 0, completed: 0 } });
  expect(screen.getByText('No courses yet')).toBeTruthy();
});
