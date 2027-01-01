import type { RestorableCourse } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { DeletedScreen } from '../DeletedScreen';
import type { DeletedView } from '../load';

const actions = vi.hoisted(() => ({
  restoreDeletedAction: vi.fn(),
  deleteForGoodAction: vi.fn(),
}));
vi.mock('../actions', () => actions);
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);

const FIRE: RestorableCourse = {
  id: 'fire',
  title: 'Fire safety',
  category: 'Safety',
  moduleCounts: { modules: 2, items: 5 },
  deletedAt: '2024-11-05T10:00:00.000Z',
  deletion: '2024-11-05T10:00:00.000123Z',
  deletedBy: 'Mara Voss',
  keptUntil: '2024-12-05T10:00:00.000Z',
};
const LONE: RestorableCourse = {
  id: 'lone',
  title: 'Welcome video',
  category: null,
  deletedAt: '2024-11-04T10:00:00.000Z',
  deletion: '2024-11-04T10:00:00.000456Z',
  deletedBy: null,
  keptUntil: '2024-12-04T10:00:00.000Z',
};
const HOME = { q: null, after: null };
const view = (rows: RestorableCourse[], state: DeletedView['state'] = HOME): DeletedView => ({
  ...{ kind: 'rows', state, rows, next: null, recovered: false },
});
const show = (shown: DeletedView = view([FIRE, LONE]), refusedSearch = false) =>
  renderInTheme(<DeletedScreen view={shown} refusedSearch={refusedSearch} />);
const row = (name: string) =>
  within(screen.getByRole('heading', { name, level: 2 }).closest('li') as HTMLElement);
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation('/admin/courses/deleted');
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('the deleted courses', () => {
  it('say what they hold, who deleted them and until when they are kept', () => {
    show();
    expect(row('Fire safety').getByText('2 modules, 5 lessons • Safety')).toBeTruthy();
    const times = (name: string) =>
      [/^Deleted/, /^Kept/].map((text) => row(name).getByText(text).textContent);
    expect(times('Fire safety')).toEqual([
      'Deleted 5 Nov 2024 by Mara Voss',
      'Kept until 5 Dec 2024',
    ]);
    expect(times('Welcome video')).toEqual(['Deleted 4 Nov 2024', 'Kept until 4 Dec 2024']);
  });

  it('are explained when there are none, with no search box and the way back', () => {
    show(view([]));
    expect(screen.getByText('No deleted courses')).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to courses' }).getAttribute('href')).toBe(
      '/admin/courses',
    );
  });

  it('lead back to the courses with the search they were opened with', () => {
    show(view([FIRE], { q: 'fire', after: 'page-2' }));
    const trail = within(screen.getByRole('navigation', { name: /breadcrumb/i }));
    expect(trail.getByRole('link').getAttribute('href')).toBe('/admin/courses?q=fire');
  });

  it('can be searched, and an empty search leads out of it', () => {
    show(view([], { q: 'ice', after: null }));
    expect(screen.getByRole('searchbox').getAttribute('value')).toBe('ice');
    expect(screen.getByRole('link', { name: 'Clear search' }).getAttribute('href')).toBe(
      '/admin/courses/deleted',
    );
  });

  it('say why they cannot be shown', () => {
    show({ kind: 'problem', state: HOME, problem: { kind: 'forbidden' } });
    expect(screen.getByRole('alert').textContent).toContain('no longer see deleted courses');
  });

  it('say that a search was too long to run', () => {
    show(view([FIRE]), true);
    expect(screen.getByText(/That search is too long/)).toBeTruthy();
  });
});

describe('restoring one', () => {
  it('happens at once, says what it lost and leads to it', async () => {
    const lost = { enrolmentRules: 1, learningPaths: 0 };
    actions.restoreDeletedAction.mockResolvedValue({ kind: 'restored', lost });
    const { rerender } = show();
    await userEvent.click(button('Restore Fire safety'));
    expect(actions.restoreDeletedAction).toHaveBeenCalledWith('fire', FIRE.deletion);
    expect((await screen.findByText(/is back as a draft/)).textContent).toContain(
      'It lost 1 assignment',
    );
    expect(screen.getByRole('link', { name: 'Open the course' }).getAttribute('href')).toBe(
      '/admin/courses/fire',
    );

    rerender(<DeletedScreen view={view([LONE])} refusedSearch={false} />);
    await waitFor(() =>
      expect(document.activeElement?.textContent).toMatch(/^“Fire safety” is back as a draft/),
    );
  });

  it('says so when it failed, and offers no way to the course', async () => {
    actions.restoreDeletedAction.mockRejectedValue(new Error('offline'));
    show();
    await userEvent.click(button('Restore Fire safety'));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be reached');
    expect(screen.queryByRole('link', { name: 'Open the course' })).toBeNull();
  });

  it('focuses the notice when the restored row leaves before the answer', async () => {
    let answer: (result: { kind: 'restored' }) => void = () => undefined;
    actions.restoreDeletedAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { rerender } = show();
    await userEvent.click(button('Restore Fire safety'));
    rerender(<DeletedScreen view={view([LONE])} refusedSearch={false} />);
    expect(screen.queryByRole('button', { name: 'Restore Fire safety' })).toBeNull();
    expect(document.activeElement).toBe(document.body);

    await act(async () => answer({ kind: 'restored' }));
    expect(document.activeElement?.textContent).toMatch(/^“Fire safety” is back as a draft/);
  });

  it('leaves moved focus alone and does not claim it after an unrelated refresh', async () => {
    actions.restoreDeletedAction.mockResolvedValue({ kind: 'restored' });
    const { rerender } = show();
    await userEvent.click(button('Restore Fire safety'));
    await screen.findByText(/“Fire safety” is back as a draft/);
    const elsewhere = button('Restore Welcome video');
    elsewhere.focus();
    rerender(<DeletedScreen view={view([LONE])} refusedSearch={false} />);
    expect(document.activeElement).toBe(elsewhere);

    rerender(<DeletedScreen view={view([])} refusedSearch={false} />);
    expect(document.activeElement).toBe(document.body);
  });

  it('says that it is gone, with the focus on that once its row left the list', async () => {
    actions.restoreDeletedAction.mockResolvedValue({ kind: 'gone' });
    const { rerender } = show();
    await userEvent.click(button('Restore Fire safety'));
    await screen.findByText(/no longer here/);
    rerender(<DeletedScreen view={view([LONE])} refusedSearch={false} />);
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/^This course is no/));
  });

  it('says so when it was deleted again since, and restores it as it is now', async () => {
    actions.restoreDeletedAction.mockResolvedValueOnce({ kind: 'deleted_again' });
    const { rerender } = show();
    await userEvent.click(button('Restore Fire safety'));
    expect((await screen.findByRole('alert')).textContent).toContain(
      '“Fire safety” was not restored. It was restored and deleted again since you opened this list, so it may have changed.',
    );
    const edited = { ...FIRE, title: 'Fire drill', deletion: '2024-11-06T10:00:00.000789Z' };
    rerender(<DeletedScreen view={view([edited, LONE])} refusedSearch={false} />);
    await waitFor(() => expect(document.activeElement).toBe(button('Restore Fire drill')));

    actions.restoreDeletedAction.mockResolvedValueOnce({ kind: 'restored' });
    await userEvent.click(button('Restore Fire drill'));
    await screen.findByText(/“Fire drill” is back as a draft/);
    expect(actions.restoreDeletedAction).toHaveBeenLastCalledWith('fire', edited.deletion);
  });

  it('is not sent twice', async () => {
    actions.restoreDeletedAction.mockReturnValue(new Promise(() => undefined));
    show();
    await userEvent.click(button('Restore Fire safety'));
    await userEvent.click(button('Restore Welcome video'));
    expect(actions.restoreDeletedAction).toHaveBeenCalledTimes(1);
  });
});

describe('deleting one now', () => {
  const question = (title = 'Fire safety') =>
    screen.findByRole('alertdialog', { name: `Delete ${title} for good?` });

  it('asks first, says it cannot be undone, and starts on Cancel', async () => {
    show();
    await userEvent.click(button('Delete now: Fire safety'));
    const asked = within(await question());
    expect(asked.getByText(/cannot be undone/)).toBeTruthy();
    expect(asked.getByText(/they are in Settings > Course backups/)).toBeTruthy();
    expect(document.activeElement).toBe(asked.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(asked.getByRole('button', { name: 'Cancel' }));
    expect(actions.deleteForGoodAction).not.toHaveBeenCalled();
  });

  it('happens after a yes', async () => {
    actions.deleteForGoodAction.mockResolvedValue({ kind: 'gone_for_good' });
    show();
    await userEvent.click(button('Delete now: Fire safety'));
    await userEvent.click(within(await question()).getByRole('button', { name: 'Delete now' }));
    expect(actions.deleteForGoodAction).toHaveBeenCalledWith('fire', FIRE.deletion);
    expect(await screen.findByText('“Fire safety” is deleted for good.')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('says that it is gone, with the focus on that once its row left the list', async () => {
    actions.deleteForGoodAction.mockResolvedValue({ kind: 'gone' });
    const { rerender } = show();
    await userEvent.click(button('Delete now: Fire safety'));
    await userEvent.click(within(await question()).getByRole('button', { name: 'Delete now' }));
    await screen.findByText(/no longer here/);
    rerender(<DeletedScreen view={view([LONE])} refusedSearch={false} />);
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/^This course is no/));
  });

  it('that was deleted again since stays, and is asked about afresh as it is now', async () => {
    actions.deleteForGoodAction.mockResolvedValueOnce({ kind: 'deleted_again' });
    const { rerender } = show();
    await userEvent.click(button('Delete now: Fire safety'));
    await userEvent.click(within(await question()).getByRole('button', { name: 'Delete now' }));
    const said = await screen.findByRole('alert');
    expect(said.textContent).toContain('“Fire safety” was restored and deleted again');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const edited = { ...FIRE, title: 'Fire drill', deletion: '2024-11-06T10:00:00.000789Z' };
    rerender(<DeletedScreen view={view([edited, LONE])} refusedSearch={false} />);
    await waitFor(() => expect(document.activeElement).toBe(button('Delete now: Fire drill')));

    actions.deleteForGoodAction.mockResolvedValueOnce({ kind: 'gone_for_good' });
    await userEvent.click(button('Delete now: Fire drill'));
    expect(screen.queryByRole('alert')).toBeNull();
    const again = await question('Fire drill');
    await userEvent.click(within(again).getByRole('button', { name: 'Delete now' }));
    await screen.findByText('“Fire drill” is deleted for good.');
    expect(actions.deleteForGoodAction.mock.calls).toEqual([
      ['fire', FIRE.deletion],
      ['fire', edited.deletion],
    ]);
  });

  it('that was deleted again and is on another page now leaves the focus to the message', async () => {
    actions.deleteForGoodAction.mockResolvedValueOnce({ kind: 'deleted_again' });
    const { rerender } = show();
    await userEvent.click(button('Delete now: Fire safety'));
    await userEvent.click(within(await question()).getByRole('button', { name: 'Delete now' }));
    await screen.findByRole('alert');
    rerender(<DeletedScreen view={view([LONE])} refusedSearch={false} />);
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/^“Fire safety” was/));
  });

  it('goes on asking when the answer about another course comes', async () => {
    let answer: (result: { kind: 'restored' }) => void = () => undefined;
    actions.restoreDeletedAction.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { rerender } = show();
    await userEvent.click(button('Restore Welcome video'));
    await userEvent.click(button('Delete now: Fire safety'));
    await question();
    await act(async () => answer({ kind: 'restored' }));
    rerender(<DeletedScreen view={view([FIRE])} refusedSearch={false} />);
    expect(screen.getByText(/“Welcome video” is back as a draft/)).toBeTruthy();

    await userEvent.click(within(await question()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.activeElement).toBe(button('Delete now: Fire safety')));
  });
});
