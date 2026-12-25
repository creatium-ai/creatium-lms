import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { LibraryScreen } from '../../LibraryScreen';
import type { LibraryCard, LibraryView } from '../../load';

const actions = vi.hoisted(() => ({ changeItemAction: vi.fn(), archiveItemAction: vi.fn() }));
vi.mock('../actions', () => actions);
vi.mock('../../actions', () => ({ addItemAction: vi.fn() }));
vi.mock('../../../_write/Writer', () => ({
  Writer: ({ title, pageId }: { title: string; pageId: string }) => (
    <p data-testid="writer">{`${title} ${pageId}`}</p>
  ),
}));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);

const HOME = '/admin/courses/library';
const NOW = { q: null, type: null, after: null, all: false, archived: false };
const PUT_AWAY = { ...NOW, archived: true };
const PAGE: LibraryCard = {
  id: '1',
  title: 'Our pricing page',
  description: null,
  kind: 'link',
  content: { kind: 'link', url: 'https://learn.example.org/price', completionRule: 'on_confirm' },
  thumbnailUrl: null,
  usedInCourses: 2,
  updatedAt: '2026-12-02T10:00:00.000Z',
};
const UPLOAD: LibraryCard = {
  id: 'c1',
  title: 'Warehouse safety',
  description: null,
  kind: 'video',
  thumbnailUrl: null,
  usedInCourses: 0,
  updatedAt: '2026-12-02T10:00:00.000Z',
  courseId: 'c1',
};
const view = (rows: LibraryCard[], state = NOW, more = {}): LibraryView => ({
  ...{ kind: 'rows', state, rows, next: null, recovered: false, total: rows.length },
  ...more,
});
const menu = (title = PAGE.title) => screen.getByRole('button', { name: `Actions for ${title}` });
const choose = async (name: string) => {
  await userEvent.click(menu());
  await userEvent.click(screen.getByRole('menuitem', { name }));
};
const names = () => screen.getAllByRole('menuitem').map((item) => item.textContent);

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation(HOME);
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('the actions of an item', () => {
  it('are to edit and to archive; an uploaded video has none', async () => {
    renderInTheme(<LibraryScreen view={view([PAGE, UPLOAD])} />);
    expect(screen.queryByRole('button', { name: 'Actions for Warehouse safety' })).toBeNull();
    await userEvent.click(menu());
    expect(names()).toEqual(['Edit', 'Archive']);
  });

  it('are to edit and to restore once it is archived', async () => {
    renderInTheme(<LibraryScreen view={view([PAGE], PUT_AWAY)} />);
    await userEvent.click(menu());
    expect(names()).toEqual(['Edit', 'Restore']);
  });

  it('leave out the edit of a type this build does not know', async () => {
    const { content: _, ...newer } = { ...PAGE, kind: 'other' as const };
    renderInTheme(<LibraryScreen view={view([newer])} />);
    await userEvent.click(menu());
    expect(names()).toEqual(['Archive']);
  });
});

describe('a page that was written here', () => {
  const { content: _, ...rest } = PAGE;
  const written: LibraryCard = { ...rest, kind: 'page', pageId: 'page-1' };
  const writer = () => screen.getByTestId('writer').textContent;

  it('opens to be written from its card', async () => {
    renderInTheme(<LibraryScreen view={view([written])} />);
    await userEvent.click(screen.getByRole('button', { name: /^Our pricing page/ }));
    expect(writer()).toBe('Our pricing page page-1');
  });

  it('opens to be written from Edit, too', async () => {
    renderInTheme(<LibraryScreen view={view([written])} />);
    await choose('Edit');
    expect(writer()).toBe('Our pricing page page-1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('editing an item', () => {
  const dialog = () => within(screen.getByRole('dialog', { name: 'Edit Our pricing page' }));
  const title = () => dialog().getByRole<HTMLInputElement>('textbox', { name: /^Title/ });
  const save = () => userEvent.click(dialog().getByRole('button', { name: 'Save' }));

  it('starts from what it is, sends what changed and goes back to the menu', async () => {
    actions.changeItemAction.mockResolvedValue({ kind: 'changed', title: 'Prices' });
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Edit');
    expect(dialog().getByText(/Courses that already have it keep their copy/)).toBeTruthy();
    expect(dialog().getByRole<HTMLInputElement>('textbox', { name: /^Link/ }).value).toBe(
      'https://learn.example.org/price',
    );
    await userEvent.clear(title());
    await userEvent.type(title(), 'Prices');
    await save();
    expect(actions.changeItemAction).toHaveBeenCalledWith('1', {
      title: 'Prices',
      seenUpdatedAt: PAGE.updatedAt,
    });
    expect(await screen.findByText('Prices is saved.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(menu()));
  });

  it('sends nothing when nothing changed', async () => {
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Edit');
    await save();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(actions.changeItemAction).not.toHaveBeenCalled();
  });

  it('says so when someone else changed the item since it was opened', async () => {
    actions.changeItemAction.mockResolvedValue({ kind: 'conflict' });
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Edit');
    await userEvent.type(title(), '!');
    await save();
    expect((await dialog().findByRole('alert')).textContent).toContain(
      'changed since you opened it',
    );
    expect(title().value).toBe('Our pricing page!');
  });

  it('takes the item as it now is around what was typed, and saves on the next press', async () => {
    const latest: LibraryCard = {
      ...PAGE,
      description: 'Their words',
      updatedAt: '2026-12-03T10:00:00.000Z',
    };
    actions.changeItemAction
      .mockResolvedValueOnce({ kind: 'changed_elsewhere', latest })
      .mockResolvedValueOnce({ kind: 'changed', title: 'Our pricing page!' });
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Edit');
    await userEvent.type(title(), '!');
    await save();
    expect((await dialog().findByRole('alert')).textContent).toContain('save again');
    expect(title().value).toBe('Our pricing page!');
    expect(dialog().getByDisplayValue('Their words')).toBeTruthy();
    expect(actions.changeItemAction).toHaveBeenCalledTimes(1);
    await save();
    expect(actions.changeItemAction).toHaveBeenLastCalledWith('1', {
      title: 'Our pricing page!',
      seenUpdatedAt: latest.updatedAt,
    });
  });

  it('says what the other one saved where both changed the same field', async () => {
    const latest: LibraryCard = { ...PAGE, title: 'Price list' };
    actions.changeItemAction.mockResolvedValue({ kind: 'changed_elsewhere', latest });
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Edit');
    await userEvent.type(title(), '!');
    await save();
    const dialogNow = within(screen.getByRole('dialog'));
    expect((await dialogNow.findByRole('alert')).textContent).toContain(
      'Title (theirs: Price list)',
    );
  });

  it('keeps what was typed when it was refused', async () => {
    actions.changeItemAction.mockResolvedValue({ kind: 'gone' });
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Edit');
    await userEvent.type(title(), ' 2');
    await save();
    expect(await dialog().findByText(/This item is no longer in the library/)).toBeTruthy();
    expect(title().value).toBe('Our pricing page 2');
  });

  describe('letters typed while it is being saved', () => {
    async function typeWhileSaving(answer: unknown): Promise<void> {
      const saving = Promise.withResolvers<unknown>();
      actions.changeItemAction.mockReturnValueOnce(saving.promise);
      renderInTheme(<LibraryScreen view={view([PAGE])} />);
      await choose('Edit');
      await userEvent.type(title(), ' 2');
      await save();
      await userEvent.type(title(), '026');
      saving.resolve(answer);
      await dialog().findByRole('alert');
    }

    it('stay when the save is refused, with the focus where it was', async () => {
      await typeWhileSaving({ kind: 'unreachable' });
      expect(title().value).toBe('Our pricing page 2026');
      expect(document.activeElement).toBe(title());
    });

    it('stay on the item as someone else saved it first', async () => {
      const latest: LibraryCard = { ...PAGE, description: 'Their words' };
      await typeWhileSaving({ kind: 'changed_elsewhere', latest });
      expect(title().value).toBe('Our pricing page 2026');
      expect(dialog().getByDisplayValue('Their words')).toBeTruthy();
    });
  });
});

describe('archiving and restoring', () => {
  const question = () => screen.getByRole('alertdialog', { name: 'Archive Our pricing page?' });
  const confirm = () =>
    userEvent.click(within(question()).getByRole('button', { name: 'Archive' }));

  it('says what happens to the courses first, and does nothing on Cancel', async () => {
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Archive');
    expect(question().textContent).toContain('Courses that already have it keep their copy');
    await userEvent.click(within(question()).getByRole('button', { name: 'Cancel' }));
    expect(actions.archiveItemAction).not.toHaveBeenCalled();
  });

  it('archives it, says so, and moves focus to the items when its card goes', async () => {
    actions.archiveItemAction.mockResolvedValue({ kind: 'done' });
    const { rerender } = renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Archive');
    await confirm();
    expect(actions.archiveItemAction).toHaveBeenCalledWith('1', true);
    expect(await screen.findByText(/Our pricing page is archived/)).toBeTruthy();
    rerender(<LibraryScreen view={view([UPLOAD])} />);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Library items' })),
    );
  });

  it('says why it was not archived', async () => {
    actions.archiveItemAction.mockRejectedValue(new Error('offline'));
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await choose('Archive');
    await confirm();
    expect((await screen.findByRole('alert')).textContent).toContain('could not be reached');
  });

  it('restores without a question', async () => {
    actions.archiveItemAction.mockResolvedValue({ kind: 'done' });
    renderInTheme(<LibraryScreen view={view([PAGE], PUT_AWAY)} />);
    await choose('Restore');
    expect(actions.archiveItemAction).toHaveBeenCalledWith('1', false);
    expect(await screen.findByText('Our pricing page is back in the library.')).toBeTruthy();
  });
});

describe('finding what was archived', () => {
  it('is a choice next to the search', async () => {
    renderInTheme(<LibraryScreen view={view([PAGE])} />);
    await userEvent.click(screen.getByRole('combobox', { name: 'Show' }));
    await userEvent.click(screen.getByRole('option', { name: 'Archived' }));
    expect(navigation.push).toHaveBeenCalledWith(`${HOME}?archived=1`, { scroll: false });
  });

  it('says when nothing is, with the way back', () => {
    renderInTheme(<LibraryScreen view={view([], PUT_AWAY)} />);
    expect(screen.getByText('Nothing is archived')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the library' }).getAttribute('href')).toBe(
      HOME,
    );
    expect(screen.getByRole('combobox', { name: 'Show' })).toBeTruthy();
  });

  it('can be reached when everything was archived', () => {
    renderInTheme(<LibraryScreen view={view([], NOW, { hasArchived: true })} />);
    expect(screen.getByRole('link', { name: 'Show archived items' }).getAttribute('href')).toBe(
      `${HOME}?archived=1`,
    );
  });
});
