import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aReportCourse, aSummary, aTeam, TEAM_ID } from '../../../../../../test/progress';
import { renderInTheme } from '../../../../../../test/render';
import type { AnalyticsState } from '../address';
import { AnalyticsScreen } from '../AnalyticsScreen';
import type { AnalyticsView } from '../load';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/analytics',
}));

const TEAMS: AnalyticsState = { days: '30', team: null, show: 'teams', q: null, after: null };
const COURSES: AnalyticsState = { ...TEAMS, show: 'courses' };
const listed = <T,>(state: AnalyticsState, rows: T[], next: string | null = null) =>
  ({ kind: 'rows', state, rows, next, recovered: false }) as const;

function show(state: AnalyticsState, changes: Partial<AnalyticsView> = {}, everyone = true) {
  const view: AnalyticsView = {
    state,
    figures: { kind: 'figures', summary: aSummary() },
    teams: listed(state, [aTeam()]),
    courses: state.show === 'teams' ? null : listed(state, [aReportCourse()]),
    teamGone: false,
    ...changes,
  };
  return renderInTheme(<AnalyticsScreen view={view} everyone={everyone} />);
}

beforeEach(() => {
  Object.values(router).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('the whole list of teams or courses', () => {
  it('has a page of its own, with the way back for the same period', () => {
    show({ ...COURSES, days: '7' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('By course');
    expect(screen.getByRole('link', { name: 'Analytics' }).getAttribute('href')).toBe(
      '/admin/analytics?days=7',
    );
    expect(screen.queryByText('Completion rate')).toBeNull();
    expect(screen.getByRole('searchbox', { name: 'Search courses by title' })).toBeTruthy();
  });

  it('turns the page, and keeps which list is open', async () => {
    show(TEAMS, { teams: listed(TEAMS, [aTeam()], 'more') });
    expect(screen.getByText('1 team on this page')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(router.push).toHaveBeenCalledWith('/admin/analytics?show=teams&after=more', {
      scroll: false,
    });
  });

  it('opens a team with its own numbers', () => {
    show({ ...TEAMS, q: 'sal' });
    const teams = within(screen.getByRole('list', { name: 'Teams' }));
    expect(teams.getByRole('link', { name: 'Sales' }).getAttribute('href')).toBe(
      `/admin/analytics?team=${TEAM_ID}`,
    );
  });

  it.each([
    { from: 'overview', show: null, team: TEAM_ID },
    { from: 'searched page', show: 'courses', team: TEAM_ID },
    { from: 'unfiltered page', show: 'courses', team: null },
  ] as const)('opens a course for the same team from the $from', (source) => {
    const { team } = source;
    const state = { ...COURSES, show: source.show, team, days: '7' } as const;
    const unit = team ? { id: team, name: 'Sales' } : null;
    const course = aReportCourse({ title: 'Sales & service' });
    const page = source.show ? { ...state, q: 'sales', after: 'later' } : state;
    show(page, {
      figures: { kind: 'figures', summary: aSummary({ unit }) },
      courses: listed(page, [course]),
    });
    const link = screen.getByRole('link', { name: course.title });
    const path = `/admin/analytics/${course.id}?course=Sales+%26+service`;
    expect(link.getAttribute('href')).toBe(team ? `${path}&team=${TEAM_ID}` : path);
  });

  it('says a search found nothing, and clears only the search', () => {
    const state = { ...COURSES, days: '90', q: 'zzz' } as const;
    show(state, { courses: listed(state, []) });
    expect(screen.getByText('No courses match')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Clear search' }).getAttribute('href')).toBe(
      '/admin/analytics?days=90&show=courses',
    );
  });

  it('tells a manager of some teams when a course will show', () => {
    const none = { courses: listed(COURSES, []) };
    show(COURSES, none, false);
    expect(screen.getByText(/once someone in your teams is enrolled/)).toBeTruthy();
    cleanup();
    show(COURSES, none);
    expect(screen.getByText(/once someone adds them/)).toBeTruthy();
  });

  it('leads back to the first page from past the end', () => {
    const state = { ...TEAMS, q: 'sal', after: 'end' };
    show(state, { teams: listed(state, []) });
    expect(screen.getByText('No more teams')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the first page' }).getAttribute('href')).toBe(
      '/admin/analytics?show=teams&q=sal',
    );
  });

  it('says why it could not be read, and that a page link went stale', () => {
    const problem = { kind: 'unavailable', reason: 'network' } as const;
    show(TEAMS, { teams: { kind: 'problem', state: TEAMS, problem } });
    expect(screen.getByRole('alert').textContent).toContain('We could not reach the server');
    cleanup();
    show(TEAMS, { teams: { ...listed(TEAMS, [aTeam()]), recovered: true } });
    expect(screen.getByText(/That page link no longer works/)).toBeTruthy();
  });
});

it.each([
  { state: TEAMS, query: 'show=teams', label: 'Search teams by name', value: '' },
  {
    state: { ...COURSES, q: 'price' },
    query: 'show=courses&q=price',
    label: 'Search courses by title',
    value: 'price',
  },
])('takes a missing team out of the address for $query', ({ state, query, label, value }) => {
  const replaced = vi.spyOn(window.history, 'replaceState');
  show(state, { teamGone: true });
  expect(screen.getByText(/That team is gone/)).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>('searchbox', { name: label }).value).toBe(value);
  expect(replaced).toHaveBeenCalledWith(null, '', `/admin/analytics?${query}`);
  replaced.mockRestore();
});

it('keeps the focus on Next until the new rows are there', async () => {
  const view: AnalyticsView = {
    state: TEAMS,
    figures: { kind: 'figures', summary: aSummary() },
    teams: listed(TEAMS, [aTeam()], 'more'),
    courses: null,
    teamGone: false,
  };
  const { rerender } = renderInTheme(<AnalyticsScreen view={view} everyone />);
  const next = screen.getByRole('button', { name: 'Next' });
  await userEvent.click(next);
  rerender(<AnalyticsScreen view={view} everyone />);
  expect(document.activeElement).toBe(next);
});
