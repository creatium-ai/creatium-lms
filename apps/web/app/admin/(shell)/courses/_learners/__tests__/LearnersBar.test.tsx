import type { LearnerStatus } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { LearnersSection } from '../LearnersSection';
import type { ChosenAmong } from '../learner-filter';
import type { LearnersView } from '../load';
import { toRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/actions', () => ({}));

interface Shown {
  status?: LearnerStatus;
  after?: string | null;
  nobody?: boolean;
  enrol?: boolean;
  problem?: boolean;
  among?: ChosenAmong;
}
function section(shown: Shown = {}) {
  const { status = 'all', after = null, nobody, enrol = false, problem, among } = shown;
  const rows = nobody ? [] : [toRow(aLearner())];
  const learners = { kind: 'learners', status, among, rows, after, next: null } as const;
  const failed = { kind: 'problem', problem: { kind: 'forbidden' } } as const;
  const view: LearnersView = problem ? failed : learners;
  return (
    <LearnersSection
      course={{ id: 'c1', title: 'Fire safety' }}
      view={view}
      base="/admin/analytics/c1?course=Fire+safety"
      abilities={{ enrol, remove: false } as never}
    />
  );
}
const show = (shown?: Shown) => renderInTheme(section(shown));
const filter = () => screen.queryByRole('button', { name: /^Show: / });
const exporting = () => screen.queryByRole<HTMLButtonElement>('button', { name: 'Export CSV' });
const push = (to: string) => expect(router.push).toHaveBeenCalledWith(to, { scroll: false });

const send = vi.fn<typeof fetch>();
const saved: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  saved.length = 0;
  vi.stubGlobal('fetch', send);
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the filter of the learners', () => {
  it('says whom the list shows, and marks that choice', async () => {
    show({ status: 'late' });
    await userEvent.click(filter()!);
    const choices = screen.getAllByRole('menuitemradio');
    expect(choices.map((one) => one.textContent)).toEqual([
      'All learners',
      'Done',
      'Overdue',
      'Not done',
      'Not started',
    ]);
    expect(filter()?.getAttribute('aria-label')).toBe('Show: Overdue');
    expect(choices.map((one) => one.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
      'false',
      'false',
    ]);
  });

  it('selects Not started by keyboard and keeps the team', async () => {
    show({ among: { kind: 'team', id: 't1', name: 'Sales' } });
    filter()!.focus();
    await userEvent.keyboard('{ArrowUp}{Enter}');
    push('/admin/analytics/c1?course=Fire+safety&team=t1&status=not_started');
  });

  it('goes to the first page of what was chosen, and keeps the rest of the address', async () => {
    show({ after: 'c9' });
    await userEvent.click(filter()!);
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Overdue' }));
    push('/admin/analytics/c1?course=Fire+safety&status=late');
  });

  it.each([
    ['finished', 'Nobody is done yet'],
    ['late', 'Nobody is overdue'],
    ['not_finished', 'Nobody still has this to do'],
    ['not_started', 'Nobody still needs to start'],
  ] as const)('says that nobody is %s, and leads back to everyone', async (status, words) => {
    show({ status, nobody: true });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByText('Nobody is enrolled yet')).toBeNull();
    expect(exporting()?.disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Show all learners' }));
    push('/admin/analytics/c1?course=Fire+safety');
  });

  it('is not there while nobody was ever enrolled, or when the list could not be read', () => {
    show({ nobody: true, enrol: true });
    expect([filter(), exporting()]).toEqual([null, null]);
    expect(screen.getByRole('button', { name: 'Enroll people' })).toBeTruthy();
    cleanup();
    show({ problem: true });
    expect([filter(), exporting()]).toEqual([null, null]);
  });

  it('is kept by the pages of the list', () => {
    show({ status: 'late', after: 'c9', nobody: true });
    const back = screen.getByRole('link', { name: 'Go to the first page' });
    expect(back.getAttribute('href')).toBe('/admin/analytics/c1?course=Fire+safety&status=late');
  });
});

describe('Export CSV', () => {
  it.each(['success', 'failure'])(
    'waits for the new filter before exporting on %s',
    async (result) => {
      let finish = (): void => undefined;
      const loading = new Promise<void>((resolve) => (finish = resolve));
      router.push.mockReturnValueOnce(loading);
      send.mockImplementation(async () => new Response('a'));
      const { rerender } = show();
      await userEvent.click(filter()!);
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'Overdue' }));
      push('/admin/analytics/c1?course=Fire+safety&status=late');
      await userEvent.click(exporting()!);
      expect(send).not.toHaveBeenCalled();
      expect(exporting()?.disabled).toBe(true);
      const columns = screen.getByRole<HTMLButtonElement>('button', { name: 'CSV columns' });
      expect(columns.disabled).toBe(false);

      await act(async () => {
        rerender(section(result === 'success' ? { status: 'late' } : { problem: true }));
        finish();
        await loading;
      });
      if (result === 'failure') {
        expect(exporting()).toBeNull();
        expect(saved).toEqual([]);
        return;
      }
      await userEvent.click(exporting()!);
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(send.mock.calls).toEqual([['/admin/analytics/c1/export?status=late']]);
      expect(saved[0]).toMatch(/^Overdue, Fire safety-/);
    },
  );

  it.each([
    ['late', 'Overdue, Fire safety'],
    ['finished', 'Done, Fire safety'],
    ['not_finished', 'Not done, Fire safety'],
    ['not_started', 'Not started, Fire safety'],
    ['all', 'All learners, Fire safety'],
  ] as const)('saves everyone that "%s" leaves, as "%s" and the day', async (status, name) => {
    send.mockResolvedValue(new Response('a'));
    show({ status, after: 'c9' });
    await userEvent.click(exporting()!);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]?.replace(/-\d{4}-\d{2}-\d{2}\.csv$/, '')).toBe(name);
    expect(send.mock.calls).toEqual([[`/admin/analytics/c1/export?status=${status}`]]);
  });

  it('exports four columns in display order for the filtered list, then restores defaults', async () => {
    send.mockImplementation(async () => new Response('a'));
    show({ status: 'late', after: 'c9', among: { kind: 'team', id: 't1', name: 'Sales' } });
    const columns = () => screen.getByRole('button', { name: /^CSV columns/ });
    const apply = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Apply' });
    const check = (name: string) => screen.getByRole('checkbox', { name });
    columns().focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(apply().disabled).toBe(true);
    check('Last activity (UTC)').focus();
    await userEvent.keyboard(' ');
    for (const label of ['Status', 'Time spent (seconds)', 'Name']) {
      await userEvent.click(check(label));
    }
    await userEvent.click(apply());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(columns().textContent).toBe('CSV columns (4)');
    await userEvent.click(exporting()!);
    await waitFor(() => expect(saved).toHaveLength(1));
    const base = '/admin/analytics/c1/export?status=late&team=t1';
    expect(send).toHaveBeenCalledWith(
      base + '&fields=name%2Cstatus%2CtimeSpentSeconds%2ClastActivityAt',
    );
    await userEvent.click(columns());
    await userEvent.click(screen.getByRole('button', { name: 'Use defaults' }));
    await userEvent.click(apply());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(exporting()!);
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(send).toHaveBeenLastCalledWith(base);
  });

  it('discards changes on Escape and returns focus to the chooser', async () => {
    show();
    const columns = screen.getByRole('button', { name: 'CSV columns' });
    await userEvent.click(columns);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Name' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(columns));
    expect(send).not.toHaveBeenCalled();
    expect(columns.textContent).toBe('CSV columns');
  });

  it('names the team or group too', async () => {
    send.mockResolvedValue(new Response('a'));
    show({ status: 'late', among: { kind: 'team', id: 't1', name: 'Leeds / Night' } });
    await userEvent.click(exporting()!);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatch(/^Overdue, Leeds Night, Fire safety-/);
  });

  it('says that it is being made, and is not asked for twice', async () => {
    let answer = (_: Response): void => undefined;
    send.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();
    await userEvent.click(exporting()!);
    const busy = screen.getByRole('button', { name: 'Exporting' });
    await userEvent.click(busy);
    expect(send).toHaveBeenCalledTimes(1);
    answer(new Response('a'));
    await waitFor(() => expect(exporting()).toBeTruthy());
  });

  it.each([
    [400, 'One file holds up to 10,000 people. Show fewer with the filter, then export again.'],
    [403, 'You can no longer export these people. Reload the page to see why.'],
    [502, 'The file could not be made just now. Try again.'],
  ])('says why there is no file after a %i, until the filter changes', async (status, words) => {
    send.mockResolvedValue(new Response(null, { status }));
    const { rerender } = show();
    await userEvent.click(exporting()!);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(words));
    expect(saved).toEqual([]);
    rerender(section({ status: 'late' }));
    expect(screen.getByRole('alert').textContent).toBe('');
  });
});
