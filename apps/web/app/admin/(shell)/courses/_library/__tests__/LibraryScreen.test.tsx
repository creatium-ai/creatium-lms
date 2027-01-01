import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { ITEM_ERRORS } from '../copy';
import { LibraryScreen } from '../LibraryScreen';
import type { LibraryView } from '../load';

const actions = vi.hoisted(() => ({ addItemAction: vi.fn() }));
vi.mock('../actions', () => actions);
vi.mock('../change/actions', () => ({ changeItemAction: vi.fn(), archiveItemAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [
    { name: 'desk-forest', src: '/one.webp', shows: 'One' },
    { name: 'team-table', src: '/two.webp', shows: 'Two' },
  ],
}));

const HOME = '/admin/courses/library';
const FIRST = { q: null, type: null, after: null, all: false, archived: false };
type Rows = Extract<LibraryView, { kind: 'rows' }>;
const rows = (changes: Partial<Rows> = {}): LibraryView => ({
  kind: 'rows',
  state: FIRST,
  rows: [
    {
      id: '1',
      title: 'Our pricing page',
      description: 'What each plan holds.',
      kind: 'link',
      thumbnailUrl: null,
      usedInCourses: 1,
      updatedAt: '2026-12-02T10:00:00.000Z',
    },
    {
      id: '2',
      title: 'Sales coach',
      description: null,
      kind: 'link',
      activity: 'coach',
      thumbnailUrl: 'https://img.example.org/a.webp',
      usedInCourses: 0,
      updatedAt: '2026-12-02T10:00:00.000Z',
    },
  ],
  next: null,
  recovered: false,
  total: 2,
  ...changes,
});
const show = (view: LibraryView, refusedSearch = false) =>
  renderInTheme(<LibraryScreen view={view} refusedSearch={refusedSearch} />);
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => within(screen.getByRole('dialog', { name: /^Add a / }));
const chooser = () => within(screen.getByRole('dialog', { name: 'What do you want to add?' }));
const openChooser = () => userEvent.click(button('Add to library'));
const choose = (name: string) => userEvent.click(chooser().getByRole('button', { name }));
const openForm = async (kind = 'Web page') => {
  await openChooser();
  await choose(kind);
};
const type = (name: RegExp, value: string) =>
  userEvent.type(dialog().getByRole('textbox', { name }), value);
const send = () => userEvent.click(dialog().getByRole('button', { name: 'Add to library' }));

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation(HOME);
  actions.addItemAction.mockReset();
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the library', () => {
  it('uses the Type select for packages and retains search and the archive scope', async () => {
    show(rows({ hasPackageItems: true, state: { ...FIRST, q: 'safety', archived: true } }));
    const types = screen.getByRole('combobox', { name: 'Type' });
    expect(types.textContent).toBe('All types');
    await userEvent.click(types);
    const choices = await screen.findAllByRole('option');
    expect(choices.slice(0, 3).map(({ textContent }) => textContent)).toEqual([
      'All types',
      'SCORM packages',
      'cmi5 packages',
    ]);
    await userEvent.click(await screen.findByRole('option', { name: 'SCORM packages' }));
    expect(navigation.push).toHaveBeenCalledWith(`${HOME}?q=safety&type=scorm&archived=1`, {
      scroll: false,
    });
  });

  it('keeps the original Type pills if package presence has not been reported', () => {
    show(rows());
    expect(screen.queryByRole('combobox', { name: 'Type' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Pages' })).toBeTruthy();
  });

  it('shows the selected saved package type on APIs that omit package presence', () => {
    show(rows({ state: { ...FIRST, type: 'cmi5' } }));
    expect(screen.getByRole('combobox', { name: 'Type' }).textContent).toBe('cmi5 packages');
  });

  it('has a place of its own in the menu, so no tabs', () => {
    show(rows());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Library');
    expect(
      screen.getByText('Videos, pages, files, coaches and roleplays for your courses.'),
    ).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('shows each item with a picture, its title and its type', () => {
    show(rows());
    const cards = within(screen.getByRole('list', { name: 'Library' })).getAllByRole('listitem');
    expect(cards.map((card) => card.textContent)).toEqual([
      'Our pricing pageWhat each plan holds.Web page, in 1 course',
      'Sales coachCoach, not in a course yet',
    ]);
    expect(cards[1]?.querySelector('img')?.getAttribute('src')).toBe(
      'https://img.example.org/a.webp',
    );
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toMatch(/^\/(one|two)\.webp$/);
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it.each([
    ['scorm', 'SCORM package'],
    ['cmi5', 'cmi5 package'],
  ] as const)('labels %s with a package icon and no generic edit', async (kind, label) => {
    const [fixture] = (rows() as Rows).rows;
    if (!fixture) {
      throw new Error('Missing library card fixture');
    }
    const packageInfo = '#33333301 · 2 Dec 2026, 10:00 UTC';
    const item = { ...fixture, kind, title: 'Starter package', packageInfo };
    show(rows({ rows: [item], total: 1 }));
    const [card] = within(screen.getByRole('list', { name: 'Library' })).getAllByRole('listitem');
    if (!card) {
      throw new Error('Missing rendered library card');
    }
    expect(within(card).getByText(`${packageInfo} · ${item.description}`)).toBeTruthy();
    const note = within(card).getByText(`${label}, in 1 course`);
    expect(note.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    await userEvent.click(button('Actions for Starter package'));
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Archive' })).toBeTruthy();
  });

  it('opens an uploaded video as the course it is; the others have no page', () => {
    const film = { id: 'c1', title: 'Warehouse safety', description: null, thumbnailUrl: null };
    const upload = {
      ...film,
      kind: 'video' as const,
      usedInCourses: 0,
      updatedAt: '2026-12-02T10:00:00.000Z',
      courseId: 'c1',
      coverPhoto: 'team-table',
    };
    const { rows: others } = rows() as Rows;
    show(rows({ rows: [upload, ...others], total: 3 }));
    const list = within(screen.getByRole('list', { name: 'Library' }));
    const links = list.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/admin/courses/c1']);
    expect(links[0]?.textContent).toBe('Warehouse safetyUploaded video');
    expect(document.querySelector('img')?.getAttribute('src')).toBe('/two.webp');
  });

  it('asks for all of them, and pages through them', async () => {
    const { rerender } = show(rows({ next: 'n1', total: 57 }));
    await userEvent.click(button('Show all 57'));
    expect(navigation.push).toHaveBeenCalledWith(`${HOME}?show=all`, { scroll: false });
    const all = { ...FIRST, all: true };
    rerender(<LibraryScreen view={rows({ state: all, next: 'n1', total: 57 })} />);
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Library items' }));
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
    expect(screen.getByText('57 items')).toBeTruthy();
    await userEvent.click(button('Next'));
    expect(navigation.push).toHaveBeenLastCalledWith(`${HOME}?show=all&after=n1`, {
      scroll: false,
    });
  });

  it('says with the search box that a short search needs Enter', () => {
    show(rows());
    const hint = screen.getByText(/Press Enter to search with fewer/);
    expect(screen.getByRole('searchbox').getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('searches as you type and filters by type', async () => {
    show(rows());
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search the library' }), 'price');
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith(`${HOME}?q=price`, { scroll: false }),
    );
    await userEvent.click(button('Roleplays'));
    expect(navigation.push).toHaveBeenCalledWith(`${HOME}?q=price&type=roleplay`, {
      scroll: false,
    });
  });

  it('says when it is empty, and when nothing matches', () => {
    show(rows({ rows: [], total: 0 }));
    expect(screen.getByText('Nothing in the library yet')).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    cleanup();
    show(rows({ rows: [], total: 0, state: { ...FIRST, type: 'video' } }));
    expect(screen.getByText('Nothing matches that search')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Type' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Clear search and filters' }).getAttribute('href'),
    ).toBe(HOME);
  });

  it('says why it could not be loaded, and when an address was put right', () => {
    const problem = { kind: 'unavailable', reason: 'network' } as const;
    show({ kind: 'problem', state: FIRST, problem, total: 0 });
    expect(screen.getByRole('alert').textContent).toContain('We could not reach the server');
    cleanup();
    show(rows(), true);
    expect(screen.getByText(/everything is shown/)).toBeTruthy();
  });

  it.each([false, true])(
    'clears search, type and Show all in the current library scope (archived: %s)',
    (archived) => {
      const state = { ...FIRST, q: 'safety', type: 'video' as const, all: true, archived };
      show(rows({ state, rows: [], total: 0 }));
      const clear = screen.getByRole('link', { name: 'Clear search and filters' });
      expect(clear.getAttribute('href')).toBe(archived ? `${HOME}?archived=1` : HOME);
    },
  );

  it.each([false, true])(
    'clears a rejected search and cursor in the current scope (archived: %s)',
    (archived) => {
      const state = {
        ...FIRST,
        q: 'safety',
        type: 'video' as const,
        all: true,
        after: 'old',
        archived,
      };
      show({ kind: 'problem', state, problem: { kind: 'search' }, total: 0 });
      const clear = screen.getByRole('link', { name: 'Clear search and filters' });
      expect(clear.getAttribute('href')).toBe(archived ? `${HOME}?archived=1` : HOME);
    },
  );
});

describe('what is assigned on its own', () => {
  const types = () =>
    within(screen.getByRole('group', { name: 'Type' }))
      .getAllByRole('button')
      .map((pill) => pill.textContent);

  it('is the last of the filters, only when there is any', () => {
    show(rows());
    expect(types()).not.toContain('On their own');
    cleanup();
    renderInTheme(<LibraryScreen view={rows({ rows: [], total: 0 })} hasOwn />);
    expect(types().at(-1)).toBe('On their own');
    expect(screen.queryByRole('link', { name: /on their own/i })).toBeNull();
  });

  it('opens its own page, with the search that is on', async () => {
    const { rerender } = renderInTheme(<LibraryScreen view={rows()} hasOwn />);
    await userEvent.click(button('On their own'));
    expect(navigation.push).toHaveBeenLastCalledWith(`${HOME}/own`);
    rerender(<LibraryScreen view={rows({ state: { ...FIRST, q: 'price' } })} hasOwn />);
    await userEvent.click(button('On their own'));
    expect(navigation.push).toHaveBeenLastCalledWith(`${HOME}/own?q=price`);
  });

  it.each([
    ['tool', 'Assessment'],
    ['package', 'Upload a package'],
    ['video', 'Upload a video'],
  ])('has a page of its own to add a %s, and says so first', async (page, name) => {
    show(rows());
    await openChooser();
    expect(chooser().getByText(/assigned on their own for now/)).toBeTruthy();
    await choose(name);
    expect(navigation.push).toHaveBeenCalledWith(`${HOME}/${page}`);
  });
});

describe('adding an item', () => {
  it('goes back to its button when nothing is chosen', async () => {
    show(rows());
    await openChooser();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(button('Add to library')));
  });

  it('adds a web page, says so and closes', async () => {
    actions.addItemAction.mockResolvedValue({ kind: 'added', title: 'Price talk' });
    show(rows());
    await openForm();
    await type(/^Link/, 'https://learn.example.org/p');
    await type(/^Title/, 'Price talk');
    await send();
    expect(actions.addItemAction).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'link',
        url: 'https://learn.example.org/p',
        title: 'Price talk',
      }),
      [],
    );
    expect(await screen.findByText('Price talk is in the library.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it('takes an embed code, which shows inside the course page', async () => {
    actions.addItemAction.mockResolvedValue({ kind: 'added', title: 'Model' });
    show(rows());
    await openForm();
    await userEvent.click(dialog().getByRole('textbox', { name: /^Link/ }));
    await userEvent.paste('<iframe src="https://lessons.example.org/1"></iframe>');
    expect(dialog().getByRole('switch').getAttribute('aria-checked')).toBe('true');
    await userEvent.click(dialog().getByRole('combobox', { name: 'What is it?' }));
    await userEvent.click(screen.getByRole('option', { name: 'Assessment' }));
    await type(/^Title/, 'Model');
    await send();
    expect(actions.addItemAction).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'link',
        url: 'https://lessons.example.org/1',
        activity: 'assessment',
        openIn: 'frame',
      }),
      [],
    );
  });

  it('takes a pasted YouTube link as a video that plays on the course page', async () => {
    actions.addItemAction.mockResolvedValue({ kind: 'added', title: 'Talk' });
    show(rows());
    await openForm();
    await userEvent.click(dialog().getByRole('textbox', { name: /^Link/ }));
    await userEvent.paste('https://www.youtube.com/watch?v=abcDEF123_-');
    await type(/^Title/, 'Talk');
    await send();
    expect(actions.addItemAction).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'link', activity: 'video', openIn: 'frame' }),
      [],
    );
  });

  it('clears a search that could hide the new item', async () => {
    actions.addItemAction.mockResolvedValue({ kind: 'added', title: 'Price talk' });
    show(rows({ state: { ...FIRST, q: 'coach' } }));
    await openForm();
    await type(/^Link/, 'https://learn.example.org/p');
    await type(/^Title/, 'Price talk');
    await send();
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith(HOME));
  });

  it('asks a coach for its ID and a video for its length', async () => {
    show(rows());
    await openForm('Coach');
    expect(screen.getByRole('dialog', { name: 'Add a coach' })).toBeTruthy();
    expect(dialog().getByRole('textbox', { name: /^ID/ })).toBeTruthy();
    await userEvent.click(dialog().getByRole('button', { name: 'Close' }));
    await openForm('Video');
    expect(dialog().queryByRole('textbox', { name: /^ID/ })).toBeNull();
    expect(dialog().getByRole('textbox', { name: 'Minutes' })).toBeTruthy();
  });

  it('says what is wrong and goes to the first wrong field', async () => {
    show(rows());
    await openForm();
    await send();
    expect(dialog().getByText(ITEM_ERRORS.url)).toBeTruthy();
    expect(dialog().getByText(ITEM_ERRORS.title)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(dialog().getByRole('textbox', { name: /^Link/ })),
    );
    expect(actions.addItemAction).not.toHaveBeenCalled();
  });

  it('keeps what was typed when it could not be sent', async () => {
    actions.addItemAction.mockRejectedValue(new Error('offline'));
    show(rows());
    await openForm();
    await type(/^Link/, 'https://learn.example.org/p');
    await type(/^Title/, 'Price talk');
    await send();
    expect(await dialog().findByText(/could not be reached/)).toBeTruthy();
    expect(dialog().getByRole<HTMLInputElement>('textbox', { name: /^Title/ }).value).toBe(
      'Price talk',
    );
  });
});

describe('the form for something new, after an answer that was lost', () => {
  it('sends it again under the same key', async () => {
    actions.addItemAction
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ kind: 'added', title: 'Price talk' });
    show(rows());
    await openForm();
    await type(/^Link/, 'https://learn.example.org/p');
    await type(/^Title/, 'Price talk');
    await send();
    await send();

    const keys = actions.addItemAction.mock.calls.map(
      ([values]) => (values as { key?: string }).key,
    );
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[\da-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });
});

const toolSave = vi.hoisted(() => vi.fn());
vi.mock('../add-tool-action', () => ({ addTool: toolSave }));
vi.mock('../../_tool/useLessonTools', () => ({
  useLessonTools: () => ({
    view: { kind: 'list', tools: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Maps' }] },
  }),
}));
it('keeps four columns for links and retries a tool with the same key', async () => {
  show(rows());
  await openChooser();
  const across = chooser().getByRole('list', { name: 'By link' }).getAttribute('data-across');
  await choose('Outside tool');
  toolSave.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(true);
  const submit = () =>
    userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Add to library' }),
    );
  await submit();
  await submit();
  expect(toolSave).toHaveBeenCalledTimes(2);
  const keys = toolSave.mock.calls.map(([item]) => item.key);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
  expect(across).not.toBe('3');
});

describe('the item the address asked for', () => {
  const card = (changes: object) => {
    const view = rows({ state: { ...FIRST, q: 'pricing' } });
    const [first] = view.kind === 'rows' ? view.rows : [];
    if (!first) {
      throw new Error('no row');
    }
    return renderInTheme(<LibraryScreen view={view} opened={{ ...first, ...changes }} />);
  };
  const content = { kind: 'link', url: 'https://a.example/', completionRule: 'on_confirm' };

  it('is open to change, over the list of its name', async () => {
    card({ content });
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(window.location.search).toBe('?q=pricing');
  });

  it('is only in the list when there is nothing to fill in', () => {
    card({ kind: 'scorm' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
