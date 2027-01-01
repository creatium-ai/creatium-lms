import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import type { PageWriterProps } from '../../../_write/PageWriter';
import { LibraryScreen } from '../../LibraryScreen';
import type { LibraryCard, LibraryView } from '../../load';

const actions = vi.hoisted(() => ({ changeItemAction: vi.fn(), archiveItemAction: vi.fn() }));
vi.mock('../actions', () => actions);
const pages = vi.hoisted(() => ({ keepPageAction: vi.fn() }));
vi.mock('../../actions', () => ({ addItemAction: vi.fn(), ...pages }));
vi.mock('../../../_write/Writer', () => ({
  Writer: ({ title, pageId, onWritten, onClose }: PageWriterProps) => (
    <>
      <p data-testid="writer">{`${title} ${pageId}`}</p>
      <input
        aria-label="Page title"
        onChange={({ target: { value } }) => onWritten({ title: value, pageId: pageId ?? '' })}
      />
      <button onClick={() => void onClose()}>Done</button>
    </>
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
const view = (rows: LibraryCard[], state: LibraryView['state'] = NOW, more = {}): LibraryView => ({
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

const { content: _, ...rest } = PAGE;
const written: LibraryCard = { ...rest, kind: 'page', pageId: 'page-1' };

describe('a page that was written here', () => {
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

type Renamed = Pick<LibraryCard, 'title'>;

/** The library with a search for "pricing" on: it shows what matches, each time it is read. */
function searched(items: LibraryCard[]) {
  let stored = items;
  let readAgain = (): void => undefined;
  const found = () => stored.filter((item) => /pricing/i.test(item.title));
  function Page(): JSX.Element {
    const [rows, setRows] = useState(found);
    readAgain = () => setRows(found());
    return <LibraryScreen view={view(rows, { ...NOW, q: 'pricing' })} />;
  }
  renderInTheme(<Page />);
  return {
    rename: (id: string, change: Renamed) => {
      stored = stored.map((item) => (item.id === id ? { ...item, ...change } : item));
    },
    readAgain: () => readAgain(),
  };
}

/** The renamed one is gone, the other one is still there, and the list around it has the focus. */
async function focusOnItems(): Promise<void> {
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Actions for Our pricing page' })).toBeNull(),
  );
  expect(menu('Pricing in brief')).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Library items' })),
  );
}

describe('writing a new title over a page that a search found', () => {
  it('moves focus to the items when it takes the page out of the search', async () => {
    const library = searched([written, { ...PAGE, id: '2', title: 'Pricing in brief' }]);
    pages.keepPageAction.mockImplementation(async ({ id, title }: Renamed & { id: string }) => {
      library.rename(id, { title });
      return { kind: 'kept', id, title, pageId: written.pageId, updatedAt: written.updatedAt };
    });
    navigation.refresh.mockImplementationOnce(library.readAgain);
    await choose('Edit');
    await userEvent.click(screen.getByRole('textbox', { name: 'Page title' }));
    await userEvent.paste('Our fees');
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    await focusOnItems();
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

  it('moves focus to the items when its new title takes it out of the search', async () => {
    const library = searched([PAGE, { ...PAGE, id: '2', title: 'Pricing in brief' }]);
    actions.changeItemAction.mockImplementation(async (id: string, change: Renamed) => {
      library.rename(id, change);
      library.readAgain();
      return { kind: 'changed', title: change.title };
    });
    await choose('Edit');
    await userEvent.clear(title());
    await userEvent.type(title(), 'Our fees');
    await save();
    expect(await screen.findByText('Our fees is saved.')).toBeTruthy();
    await focusOnItems();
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

  it.each(['done', 'unreachable'])('makes a pending restore visible until %s', async (kind) => {
    const pending = Promise.withResolvers<{ kind: string }>();
    actions.archiveItemAction
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue({ kind: 'done' });
    const second = { ...PAGE, id: '2', title: 'Delivery guide' };
    renderInTheme(<LibraryScreen view={view([PAGE, second], PUT_AWAY)} />);
    await choose('Restore');
    const notice = screen.getByText('Restoring Our pricing page…');
    expect(notice.closest('[role="status"]')).toBeTruthy();

    await userEvent.click(menu(second.title));
    const restore = () => screen.getByRole('menuitem', { name: 'Restore' });
    const edit = screen.getByRole('menuitem', { name: 'Edit' });
    expect(restore().getAttribute('aria-disabled')).toBe('true');
    await userEvent.keyboard('{End}');
    expect(document.activeElement).toBe(edit);
    expect(actions.archiveItemAction).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');

    pending.resolve({ kind });
    await waitFor(() => expect(notice.isConnected).toBe(false));
    const outcome = kind === 'done' ? /back in the library/ : /could not be reached/;
    expect(screen.getByText(outcome)).toBeTruthy();
    await userEvent.click(menu(second.title));
    expect(restore().hasAttribute('aria-disabled')).toBe(false);
    await userEvent.keyboard('{End}{Enter}');
    expect(actions.archiveItemAction).toHaveBeenLastCalledWith(second.id, false);
  });

  it('says why an outside tool stays archived once its tool was removed', async () => {
    actions.archiveItemAction.mockResolvedValue({ kind: 'conflict' });
    const { content: _, ...tool } = { ...PAGE, kind: 'lti' as const };
    renderInTheme(<LibraryScreen view={view([tool], PUT_AWAY)} />);
    await choose('Restore');
    expect((await screen.findByRole('alert')).textContent).toContain('its tool was removed');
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
