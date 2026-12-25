import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aReportCourse, aSummary, aTeam, TEAM_ID } from '../../../../../../test/progress';
import { renderInTheme } from '../../../../../../test/render';
import { AnalyticsScreen } from '../AnalyticsScreen';
import type { AnalyticsView, CoursesView, TeamsView } from '../load';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/analytics',
}));

const STATE = { days: '30', team: null, show: null, q: null, after: null } as const;
const DOWN = { kind: 'problem', problem: { kind: 'unavailable', reason: 'network' } } as const;
const rows = (changes: Partial<Extract<CoursesView, { kind: 'rows' }>> = {}): CoursesView => ({
  kind: 'rows',
  state: STATE,
  rows: [aReportCourse()],
  next: null,
  recovered: false,
  ...changes,
});
const teams = (changes: Partial<Extract<TeamsView, { kind: 'rows' }>> = {}): TeamsView => ({
  kind: 'rows',
  state: STATE,
  rows: [aTeam()],
  next: null,
  recovered: false,
  ...changes,
});
const view = (changes: Partial<AnalyticsView> = {}): AnalyticsView => ({
  state: STATE,
  figures: { kind: 'figures', summary: aSummary() },
  teams: teams(),
  courses: rows(),
  teamGone: false,
  ...changes,
});
const show = (changes: Partial<AnalyticsView> = {}, everyone = true) =>
  renderInTheme(<AnalyticsScreen view={view(changes)} everyone={everyone} />);
const bars = () => within(screen.getByRole('list', { name: 'Courses' }));

beforeEach(() => {
  Object.values(router).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the analytics page', () => {
  it('shows the figures, and each course with the way to its learners', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Analytics');
    expect(screen.getByText('3,912')).toBeTruthy();
    const row = bars().getByRole('listitem');
    expect(row.textContent).toContain('42 of 50 finished');
    expect(row.textContent).toContain('84%');
    expect(bars().getByRole('link').getAttribute('href')).toBe(
      `/admin/analytics/${aReportCourse().id}?course=Handling+price+objections`,
    );
  });

  it('asks for another period, and keeps the team', async () => {
    const state = { ...STATE, team: TEAM_ID };
    show({ state, courses: rows({ state }) });
    await userEvent.click(screen.getByRole('tab', { name: '7 days' }));
    expect(router.push).toHaveBeenCalledWith(`/admin/analytics?days=7&team=${TEAM_ID}`, {
      scroll: false,
    });
  });

  it('writes under each number what it is compared with, with nothing to point at', () => {
    show();
    const cards = within(screen.getByRole('region', { name: 'Learning in numbers' }));
    const said = cards.getAllByRole('definition').map((node) => node.textContent);
    expect(said).toEqual([
      ...['49%', '60 of 122 enrollments'],
      ...['118', 'In the last 30 days'],
      ...['97', 'Down 3% on the 30 days before'],
      ...['3,912', 'Up 30% on the 30 days before'],
    ]);
    expect(document.querySelector('dl [tabindex]')).toBeNull();
  });

  it('folds away what is counted, so that Enrolled and the total of the rate can differ', async () => {
    show();
    const fold = screen.getByText('What is counted').closest('details');
    expect(fold?.open).toBe(false);
    await userEvent.click(screen.getByText('What is counted'));
    expect(fold?.open).toBe(true);
    expect(fold?.querySelector('p')?.textContent).toBe(
      'Enrolled and Completed also count enrollments removed, people deactivated and courses unpublished since. Active learners include people deactivated since. Completion rate leaves out removed enrollments, deactivated people and unpublished courses.',
    );
    cleanup();
    show({ figures: DOWN });
    expect(screen.queryByText('What is counted')).toBeNull();
  });

  it('leads to the whole list only when there is more than it shows', () => {
    show({ courses: rows({ next: 'more' }) });
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('link', { name: 'See all: By team' })).toBeNull();
    expect(screen.getByRole('link', { name: 'See all: By course' }).getAttribute('href')).toBe(
      '/admin/analytics?show=courses',
    );
  });

  it('tells a manager of some teams whose numbers these are, with their courses', () => {
    const summary = aSummary({ covers: { units: [TEAM_ID] } });
    show({ figures: { kind: 'figures', summary } }, false);
    // As a fact, which a phone shows too.
    const whose = screen.getByText(/in the teams you manage/);
    expect(whose.closest('[data-fact]')).not.toBeNull();
    expect(bars().getByRole('link')).toBeTruthy();
  });
});

describe('the teams on the analytics page', () => {
  it('shows each day as a table too, for someone who cannot see the chart', () => {
    show();
    const table = within(screen.getByRole('table', { name: 'Learning activity' }));
    expect(table.getByRole('row', { name: 'Dec 21 90 3,900' })).toBeTruthy();
    expect(screen.getByText('Days end at 10:00 UTC')).toBeTruthy();
  });

  it('opens a team with its own numbers, and keeps the period', () => {
    show({ state: { ...STATE, days: '7' } });
    const teams = within(screen.getByRole('list', { name: 'Teams' }));
    expect(teams.getByRole('link', { name: 'Sales' }).getAttribute('href')).toBe(
      `/admin/analytics?days=7&team=${TEAM_ID}`,
    );
  });

  it('names the team chosen, and exports that team', () => {
    const summary = aSummary({ unit: { id: TEAM_ID, name: 'Sales' } });
    const state = { ...STATE, team: TEAM_ID };
    show({ state, figures: { kind: 'figures', summary }, courses: rows({ state }) });
    expect(screen.getByText('How learning is going in Sales.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Team/ }).textContent).toContain('Sales');
    const form = screen.getByRole('button', { name: 'Export' }).closest('form');
    expect(form?.getAttribute('action')).toBe('/admin/analytics/export');
    expect(Object.fromEntries(new FormData(form ?? undefined))).toEqual({
      days: '30',
      team: TEAM_ID,
    });
  });

  it('offers no filter where there are no teams', () => {
    show({ teams: teams({ rows: [] }) });
    expect(screen.queryByRole('button', { name: /^Team/ })).toBeNull();
    expect(screen.queryByText('By team')).toBeNull();
  });

  it('says that the team in the address is gone, or that the file could not be made', () => {
    show({ teamGone: true });
    expect(screen.getByText(/That team is gone/)).toBeTruthy();
    cleanup();
    renderInTheme(<AnalyticsScreen view={view()} everyone exportFailed />);
    expect(screen.getByText(/The file could not be made/)).toBeTruthy();
  });
});

describe('the analytics page with something missing', () => {
  it('draws no bar for a course no one is enrolled in, and explains a lighter bar only when there is one', () => {
    show({ courses: rows({ rows: [aReportCourse({ learners: 0, completed: 0 })] }) });
    expect(bars().getByRole('listitem').textContent).toBe(
      'Handling price objectionsNo one enrolled',
    );
    expect(screen.queryByText('Lighter bars are under 60%')).toBeNull();
    cleanup();
    show({ courses: rows({ rows: [aReportCourse({ completed: 10 })] }) });
    expect(screen.getByText('Lighter bars are under 60%')).toBeTruthy();
  });

  it('says there are no courses yet', () => {
    show({ courses: rows({ rows: [] }) });
    expect(screen.getByText('No courses yet')).toBeTruthy();
  });

  it('keeps one part when the other could not be read', () => {
    show({ figures: DOWN });
    expect(screen.getByRole('alert').textContent).toContain('We could not reach the server');
    expect(bars().getByRole('link')).toBeTruthy();
    cleanup();
    show({ courses: { ...DOWN, state: STATE } });
    expect(screen.getByText('3,912')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('still says a team is chosen when its figures could not be read', () => {
    show({ state: { ...STATE, team: TEAM_ID }, figures: DOWN });
    expect(screen.getByRole('button', { name: /^Team/ }).textContent).toContain('Chosen team');
  });

  it('says it once when neither could be read', () => {
    show({ figures: DOWN, teams: { ...DOWN, state: STATE }, courses: { ...DOWN, state: STATE } });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByRole('tablist', { name: 'Period' })).toBeNull();
  });
});
