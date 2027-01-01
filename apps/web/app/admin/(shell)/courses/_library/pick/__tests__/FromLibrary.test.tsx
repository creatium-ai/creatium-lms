import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_CALLS } from '../../../_write/pages-client';
import { aLessonFile } from '../../../../../../../test/lesson-files';
import { renderInTheme } from '../../../../../../../test/render';
import type { FindResult, LibraryPick } from '../find-items';
import { FromLibrary, type FromLibraryProps } from '../FromLibrary';

const actions = vi.hoisted(() => ({ findItemsAction: vi.fn() }));
vi.mock('../actions', () => actions);

const pick = (id: string, title: string): LibraryPick => ({
  id,
  title,
  description: null,
  content: { kind: 'link', url: `https://example.org/${id}`, completionRule: 'on_confirm' },
});
const SALES = pick('1', 'Sales guide');
const MANAGER = pick('2', 'Manager guide');
const found = (items: LibraryPick[], next: string | null = null): FindResult => ({
  kind: 'found',
  items,
  next,
});
const answers = (...results: FindResult[]) =>
  results.forEach((result) => actions.findItemsAction.mockResolvedValueOnce(result));
const show = (props: Partial<FromLibraryProps> = {}) => {
  const onToggle = vi.fn();
  renderInTheme(<FromLibrary chosen={[]} onToggle={onToggle} {...props} />);
  return onToggle;
};
const tile = (name: string) => screen.findByRole<HTMLButtonElement>('button', { name });
const list = () => screen.findByRole('list', { name: 'Library items' });
const rows = async () =>
  within(await list())
    .getAllByRole('listitem')
    .map((row) => row.textContent);
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const type = (text: string) =>
  userEvent.type(screen.getByRole('searchbox', { name: 'Search the library' }), text);

beforeEach(() => void actions.findItemsAction.mockReset());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the library in the Add lesson popup', () => {
  it('reads the first local image of a page only after its card is visible', async () => {
    const pageId = '33333333-3333-4333-8333-333333333319';
    const pictureId = '33333333-3333-4333-8333-333333333320';
    const read = vi.spyOn(PAGE_CALLS, 'read').mockResolvedValue({
      ok: true,
      data: {
        id: pageId,
        revision: 1,
        doc: { type: 'doc', content: [{ type: 'image', attrs: { pictureId, alt: 'Demo' } }] },
      },
    });
    const observed = vi.fn();
    let reveal!: () => void;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          reveal = () => callback([{ isIntersecting: true }]);
        }
        observe = observed;
        disconnect() {}
      },
    );
    answers(found([{ ...SALES, content: { kind: 'page', pageId } }]));
    show();
    await waitFor(() => expect(observed).toHaveBeenCalled());
    const button = screen.getByRole('button', { name: /Sales guide/ });
    expect(read).not.toHaveBeenCalled();
    await act(async () => reveal());
    expect(button.querySelector('img')?.getAttribute('src')).toContain(
      '/admin-api/lesson-pictures/' + pictureId + '/thumbnail',
    );
    expect(read).toHaveBeenCalledExactlyOnceWith(pageId);
  });

  it('says which type of file a lesson is', async () => {
    answers(found([{ ...SALES, content: { kind: 'file', file: aLessonFile() } }]));
    show();
    expect((await tile('Sales guide PDF')).disabled).toBe(false);
  });

  it('uses the current LMS for a local picture stored with another LMS in its address', async () => {
    const id = '33333333-3333-4333-8333-333333333320';
    const address = '/admin-api/lesson-pictures/' + id;
    answers(found([{ ...SALES, thumbnailUrl: address + '?lms=old' }]));
    show();
    const button = await tile('Sales guide Web page');
    expect(button.querySelector('img')?.getAttribute('src')).toBe(address + '/thumbnail');
  });

  it('keeps the original local thumbnail visible when chosen and falls back on error', async () => {
    const poster = { ...SALES, thumbnailUrl: '/assets/sales.webp' };
    answers(found([poster, MANAGER]));
    show({ chosen: [poster] });
    const button = await tile('Sales guide Web page');
    const picture = button.querySelector('img');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(picture?.getAttribute('src')).toBe(
      new URL('/assets/sales.webp', window.location.origin).href,
    );
    expect(picture?.getAttribute('loading')).toBe('lazy');
    expect(picture?.getAttribute('width')).toBe('320');
    expect(document.querySelectorAll('img')).toHaveLength(1);
    if (picture) {
      fireEvent.error(picture);
    }
    expect(button.querySelector('img')).toBeNull();
    expect(button.querySelector('svg')).toBeTruthy();
  });

  it.each([
    'https://other.example.org/a.jpg',
    '//other.example.org/b.png',
    'data:image/png,invalid',
    '/admin-api/lesson-pictures/not-an-id',
    'https://[',
  ])('does not load %s', async (thumbnailUrl) => {
    answers(found([{ ...SALES, thumbnailUrl }]));
    show();
    const button = await tile('Sales guide Web page');
    expect(button.querySelector('img')).toBeNull();
    expect(button.querySelector('svg')).toBeTruthy();
  });

  it('shows the library and hands the chosen item to the popup', async () => {
    answers(found([SALES, MANAGER]));
    const onToggle = show();
    expect(await rows()).toEqual(['Sales guide Web page', 'Manager guide Web page']);
    await press('Manager guide Web page');
    expect(onToggle).toHaveBeenCalledExactlyOnceWith(MANAGER);
  });

  it('shows an icon and no picture, what is chosen, and what went in already', async () => {
    answers(found([SALES, MANAGER]));
    show({ chosen: [SALES], added: [MANAGER.id] });
    expect((await tile('Sales guide Web page')).getAttribute('aria-pressed')).toBe('true');
    const other = await tile('Manager guide Web page, added');
    expect(other.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelectorAll('img')).toHaveLength(0);
    expect(other.querySelector('svg')).toBeTruthy();
  });

  it('takes no more than fits, and lets go of what is chosen', async () => {
    answers(found([SALES, MANAGER]));
    show({ chosen: [SALES], isFull: true });
    expect((await tile('Sales guide Web page')).disabled).toBe(false);
    expect((await tile('Manager guide Web page')).disabled).toBe(true);
  });

  it('shows one type only, and keeps to it for a search', async () => {
    answers(found([SALES]), found([]), found([]));
    show();
    await list();
    await userEvent.click(screen.getByRole('combobox', { name: 'Type' }));
    await userEvent.click(screen.getByRole('option', { name: 'Videos' }));
    expect(actions.findItemsAction).toHaveBeenLastCalledWith({ kind: 'video' });
    expect(await screen.findByText(/Nothing found/)).toBeTruthy();
    await type('sales');
    await waitFor(() =>
      expect(actions.findItemsAction).toHaveBeenLastCalledWith({ kind: 'video', search: 'sales' }),
    );
  });

  it('says that it is loading, for everyone to see', async () => {
    let answer: (result: FindResult) => void = () => undefined;
    actions.findItemsAction.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    show();
    const lines = screen.getAllByText('Loading the library.');
    expect(lines.map((line) => line.getAttribute('role') ?? 'shown')).toEqual(['shown', 'status']);
    answer(found([SALES]));
    expect(await rows()).toHaveLength(1);
    expect(screen.queryByText('Loading the library.')).toBeNull();
  });

  it('searches as you type', async () => {
    answers(found([SALES, MANAGER]), found([SALES]));
    show();
    await list();
    await type('sales');
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(actions.findItemsAction).toHaveBeenLastCalledWith({ search: 'sales' });
  });

  it('rejects a late page during the search delay and preserves deliberate choices', async () => {
    const oldPage = Promise.withResolvers<FindResult>();
    answers(found([MANAGER], 'n1'));
    actions.findItemsAction.mockReturnValueOnce(oldPage.promise);
    answers(found([MANAGER]));
    const onToggle = show({ chosen: [MANAGER] });
    await press('Show more');
    vi.useFakeTimers();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'manager' } });
    await act(async () => oldPage.resolve(found([SALES])));
    const stale = screen.queryByRole('button', { name: /Sales guide/ });
    if (stale) {
      fireEvent.click(stale);
    }
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.queryByRole('list', { name: 'Library items' })).toBeNull();
    expect(actions.findItemsAction).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTimeAsync(350));
    expect(actions.findItemsAction).toHaveBeenLastCalledWith({ search: 'manager' });
    expect(screen.getByRole('button', { name: /Manager guide/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('drops the previous cursor immediately and cancels the queued read on clear', async () => {
    answers(found([SALES], 'n1'), found([MANAGER]));
    show();
    await list();
    vi.useFakeTimers();
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'manager' } });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    fireEvent.change(input, { target: { value: '' } });
    expect(actions.findItemsAction).toHaveBeenLastCalledWith({});
    await act(async () => vi.advanceTimersByTimeAsync(350));
    expect(actions.findItemsAction).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: /Manager guide/ })).toBeTruthy();
  });

  it('shows more, and moves focus to the list when there is no more', async () => {
    answers(found([SALES], 'n1'), found([MANAGER]));
    show();
    await press('Show more');
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    expect(actions.findItemsAction).toHaveBeenLastCalledWith({ cursor: 'n1' });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(document.activeElement).toBe(await list());
  });

  it('says when the library is empty, and when nothing was found', async () => {
    answers(found([]), found([]));
    show();
    expect(await screen.findByText(/Nothing in the library yet/)).toBeTruthy();
    await type('zebra');
    expect(await screen.findByText(/Nothing found/)).toBeTruthy();
  });

  it('keeps the items when only the next page failed, and asks for that page again', async () => {
    answers(found([SALES], 'n1'), { kind: 'unreachable' }, found([MANAGER]));
    show();
    await press('Show more');
    expect((await screen.findByRole('alert')).textContent).toContain('could not be reached');
    expect(await rows()).toHaveLength(1);
    await press('Try again');
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    expect(actions.findItemsAction).toHaveBeenLastCalledWith({ cursor: 'n1' });
  });

  it('does not let a slow answer replace a later one', async () => {
    let late: (result: FindResult) => void = () => undefined;
    actions.findItemsAction.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    answers(found([SALES]));
    show();
    await type('sales');
    expect(await rows()).toHaveLength(1);
    late(found([SALES, MANAGER]));
    await Promise.resolve();
    expect(await rows()).toHaveLength(1);
  });

  it('keeps deliberate selections while replacing results for a new search', async () => {
    const oldPage = Promise.withResolvers<FindResult>();
    const newSearch = Promise.withResolvers<FindResult>();
    answers(found([SALES, MANAGER], 'n1'));
    actions.findItemsAction
      .mockReturnValueOnce(oldPage.promise)
      .mockReturnValueOnce(newSearch.promise);
    const onToggle = show({ chosen: [MANAGER] });
    await press('Show more');
    await type('manager');
    await waitFor(() =>
      expect(actions.findItemsAction).toHaveBeenLastCalledWith({ search: 'manager' }),
    );
    expect(screen.getByRole('status').textContent).toBe('Loading the library.');
    await act(async () => oldPage.resolve(found([pick('3', 'Obsolete page result')])));
    expect(screen.queryByRole('list', { name: 'Library items' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(onToggle).not.toHaveBeenCalled();

    await act(async () => newSearch.resolve(found([MANAGER])));
    expect(await rows()).toEqual(['Manager guide Web page']);
    expect((await tile('Manager guide Web page')).getAttribute('aria-pressed')).toBe('true');
  });

  it.each(['forbidden', 'signed_out'] as const)(
    'starts at page one after a later page reports %s',
    async (kind) => {
      answers(found([SALES]), found([SALES], 'n1'), { kind }, found([MANAGER]));
      show();
      await tile('Sales guide Web page');
      await type('guide');
      await press('Show more');
      expect(actions.findItemsAction).toHaveBeenLastCalledWith({ search: 'guide', cursor: 'n1' });
      await screen.findByRole('alert');
      expect(screen.queryByRole('list', { name: 'Library items' })).toBeNull();

      await press('Try again');
      expect(actions.findItemsAction).toHaveBeenLastCalledWith({ search: 'guide' });
      expect(await rows()).toEqual(['Manager guide Web page']);
    },
  );
});
