import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aReportCourse, aSummary, aTeam, TEAM_ID } from '../../../../../../test/progress';
import { renderInTheme } from '../../../../../../test/render';
import { AnalyticsScreen } from '../AnalyticsScreen';
import type { AnalyticsView } from '../load';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/analytics',
}));

const STATE = { days: '30', team: null, show: null, q: null, after: null } as const;
function view(changes: Partial<AnalyticsView> = {}): AnalyticsView {
  const listed = { kind: 'rows', state: STATE, next: null, recovered: false } as const;
  return {
    state: STATE,
    figures: { kind: 'figures', summary: aSummary() },
    teams: { ...listed, rows: [aTeam()] },
    courses: { ...listed, rows: [aReportCourse()] },
    teamGone: false,
    ...changes,
  };
}
const inSales = (name = 'Sales') =>
  view({
    state: { ...STATE, team: TEAM_ID },
    figures: { kind: 'figures', summary: aSummary({ unit: { id: TEAM_ID, name } }) },
  });
const screenOf = (given: AnalyticsView, everyone = true) => (
  <AnalyticsScreen view={given} everyone={everyone} />
);
const show = (given = view(), everyone = true) => renderInTheme(screenOf(given, everyone));
const button = () => screen.getByRole('button', { name: /^Export/ });
const open = () => userEvent.click(button());
const choose = async (name: string) => {
  await open();
  await userEvent.click(screen.getByRole('menuitem', { name }));
};

const send = vi.fn<typeof fetch>();
const saved: string[] = [];
const sent: Record<string, FormDataEntryValue>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  saved.length = 0;
  sent.length = 0;
  send.mockResolvedValue(new Response('file'));
  vi.stubGlobal('fetch', send);
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download.replace(/\d{4}-\d\d-\d\d/, 'DAY'));
  });
  vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(function (
    this: HTMLFormElement,
  ) {
    sent.push({ to: this.getAttribute('action')!, ...Object.fromEntries(new FormData(this)) });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('what Export offers', () => {
  it('has the totals first, then the people by how they stand', async () => {
    show();
    await open();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Totals, last 30 days',
      'All learners',
      'Done',
      'Overdue',
      'Not done',
      'Not started',
    ]);
  });

  it.each([
    ['everyone', view(), true, 'Everyone'],
    ['the teams a manager has', view(), false, 'Your teams'],
    ['the team chosen', inSales(), true, 'Sales'],
  ])(
    'says whom the people are of, and that it is as of today (%s)',
    async (_, given, all, whom) => {
      show(given, all);
      await open();
      const people = screen.getByRole('group', {
        name: `${whom}, in every course, as of today`,
      });
      expect(within(people).getAllByRole('menuitem')).toHaveLength(5);
    },
  );

  it('asks for the totals as before, at the address and with the team and period of the page', async () => {
    show(inSales());
    await choose('Totals, last 30 days');
    expect(sent).toEqual([{ to: '/admin/analytics/export', days: '30', team: TEAM_ID }]);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('retrying a failed totals export', () => {
  const failure = () => screen.queryByText(/The file could not be made/);

  it('keeps the warning for a people export and until the totals form actually submits', async () => {
    renderInTheme(<AnalyticsScreen view={inSales()} everyone exportFailed />);
    await choose('Overdue');
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(failure()).toBeTruthy();
    // The stub records a request without dispatching a submit event.
    await choose('Totals, last 30 days');
    expect(failure()).toBeTruthy();
  });

  it.each([false, true])(
    'retires only the previous totals warning on submit (team gone: %s)',
    async (teamGone) => {
      vi.mocked(HTMLFormElement.prototype.requestSubmit).mockRestore();
      const page = () =>
        renderInTheme(<AnalyticsScreen view={view({ teamGone })} everyone exportFailed />);
      const { container, unmount } = page();
      container
        .querySelector('form')!
        .addEventListener('submit', (event) => event.preventDefault());
      expect(failure()).toBeTruthy();
      await choose('Totals, last 30 days');
      expect(failure()).toBeNull();
      expect(Boolean(screen.queryByText(/That team is gone/))).toBe(teamGone);
      unmount();
      page();
      expect(failure()).toBeTruthy();
    },
  );
});

describe('the people of every course as a file', () => {
  it('is saved under the choice and whom it is of', async () => {
    show();
    await choose('Overdue');
    expect(send).toHaveBeenCalledWith('/admin/analytics/learners/export?status=late');
    await waitFor(() => expect(saved).toEqual(['Overdue, Everyone-DAY.csv']));
    expect(sent).toEqual([]);
  });

  it('is of the team chosen, with no sign in the name a computer cannot save', async () => {
    show(inSales('Sales / North'));
    await choose('All learners');
    expect(send).toHaveBeenCalledWith(
      `/admin/analytics/learners/export?status=all&team=${TEAM_ID}`,
    );
    await waitFor(() => expect(saved).toEqual(['All learners, Sales North-DAY.csv']));
  });

  it('says on the button that it is being made', async () => {
    let finish: (answer: Response) => void = () => undefined;
    send.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show();
    await choose('Done');
    expect(button().textContent).toContain('Exporting');
    expect(button().getAttribute('aria-busy')).toBe('true');
    await open();
    button().focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.queryByRole('menu')).toBeNull();
    finish(new Response('file'));
    await waitFor(() => expect(button().textContent).toBe('Export'));
  });

  it.each([
    [400, /holds up to 10,000 lines.*Choose one team, or only Overdue/],
    [403, /You can no longer export these people/],
    [500, /could not be made/],
  ])('says why there is none, and what helps (%i)', async (status, words) => {
    send.mockResolvedValue(new Response(null, { status }));
    show();
    await choose('All learners');
    expect((await screen.findByRole('alert')).textContent).toMatch(words);
    expect(saved).toEqual([]);
  });

  it('no longer says so once another team is chosen', async () => {
    send.mockResolvedValue(new Response(null, { status: 400 }));
    const { rerender } = show();
    await choose('All learners');
    await screen.findByRole('alert');
    rerender(screenOf(inSales()));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
