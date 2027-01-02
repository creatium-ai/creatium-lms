import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import type { ShellGroup } from '../../_ui/shell-model';
import { searchAction } from '../actions';
import { AdminSearch, SearchTile } from '../AdminSearch';
import type { HitGroup } from '../types';

vi.mock('../actions', () => ({ searchAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const search = vi.mocked(searchAction);
const MENU: ShellGroup[] = [];
const COURSES: HitGroup = {
  kind: 'courses',
  hits: [
    { id: 'c1', title: 'Selling well', note: 'Draft', href: '/admin/courses/c1' },
    { id: 'c2', title: 'Selling more', href: '/admin/courses/c2' },
  ],
  more: '/admin/courses?q=selling',
};
const PEOPLE: HitGroup = {
  kind: 'people',
  hits: [{ id: 'p1', title: 'Selma Berg', href: '/admin/people/p1' }],
  more: null,
};

const show = (children?: ReactNode) =>
  renderInTheme(
    <AdminSearch menu={MENU}>
      <SearchTile place="rail" />
      <SearchTile place="phone" />
      {children}
    </AdminSearch>,
  );
const press = (init: KeyboardEventInit, on: Element = document.body) =>
  fireEvent.keyDown(on, { key: 'k', ctrlKey: true, ...init });
const field = () => screen.getByRole('combobox', { name: 'Search everything' });
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const wait = (ms = 250) => act(() => vi.advanceTimersByTimeAsync(ms));
const isOpen = () => screen.queryByRole('dialog', { name: 'Search' }) !== null;
const chosen = () => screen.getByRole('option', { selected: true }).textContent;
const key = (name: string) => fireEvent.keyDown(field(), { key: name });
async function find(text = 'sel') {
  press({});
  type(text);
  await wait();
}

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers();
  search.mockReset().mockResolvedValue([COURSES, PEOPLE]);
  resetNavigation('/admin/people');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the way to the admin search', () => {
  it('is one button and Ctrl+K, and focus comes back', async () => {
    show();
    const tile = screen.getByRole('button', { name: 'Search everything' });
    tile.focus();
    fireEvent.click(tile);
    expect(document.activeElement).toBe(field());
    fireEvent.keyDown(field(), { key: 'Escape' });
    await wait(1000);
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(tile);
    press({});
    expect(isOpen()).toBe(true);
  });

  it.each([{ shiftKey: true }, { altKey: true }, { ctrlKey: false }, { key: 'j' }])(
    'is not %j',
    (keys) => {
      show();
      press(keys);
      expect(isOpen()).toBe(false);
    },
  );

  it('leaves the keys to a text that is written and to an open window', () => {
    show(
      <>
        <div data-testid="text" />
        <div role="dialog" aria-modal="true" data-testid="window" />
      </>,
    );
    const text = screen.getByTestId('text');
    Object.defineProperty(text, 'isContentEditable', { value: true });
    press({});
    expect(isOpen()).toBe(false);
    screen.getByTestId('window').removeAttribute('aria-modal');
    press({}, text);
    expect(isOpen()).toBe(false);
    press({});
    expect(isOpen()).toBe(true);
  });

  it('is off where a course is made on the full screen', () => {
    navigation.pathname = '/admin/courses/new';
    show();
    press({});
    expect(isOpen()).toBe(false);
  });
});

describe('the results of the admin search', () => {
  it('come once the person stops typing, by kind', async () => {
    show();
    press({});
    type('s');
    await wait();
    expect(search).not.toHaveBeenCalled();
    type('se');
    await wait(100);
    type(' sel ');
    await wait(249);
    expect(search).not.toHaveBeenCalled();
    await wait(1);
    expect(search.mock.calls).toEqual([['sel']]);
    const courses = within(screen.getByRole('group', { name: 'Courses' }));
    expect(courses.getAllByRole('option').map((line) => line.textContent)).toEqual([
      'Selling wellDraft',
      'Selling more',
      'See all in Courses',
    ]);
    expect(screen.getByRole('option', { name: 'Selma Berg' }).getAttribute('href')).toBe(
      '/admin/people/p1',
    );
    expect(screen.getByRole('status').textContent).toBe('4 results.');
  });

  it('are walked with the arrows, round both ends, while the field keeps focus', async () => {
    show();
    await find();
    expect(chosen()).toBe('Selling wellDraft');
    key('ArrowDown');
    expect(chosen()).toBe('Selling more');
    key('ArrowUp');
    key('ArrowUp');
    expect(chosen()).toBe('Selma Berg');
    expect(field().getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { selected: true }).id,
    );
    key('ArrowDown');
    expect(chosen()).toBe('Selling wellDraft');
    expect(document.activeElement).toBe(field());
  });

  it('open with Enter, but not while they are of older words', async () => {
    const opened = vi.fn((event: Event) => event.preventDefault());
    show();
    await find();
    screen.getByRole('option', { name: 'Selma Berg' }).addEventListener('click', opened);
    key('ArrowUp');
    type('selm');
    key('Enter');
    expect(opened).not.toHaveBeenCalled();
    type('sel');
    key('Enter');
    expect(opened).toHaveBeenCalledOnce();
  });

  it('drop an answer that comes after other words', async () => {
    let late: (found: HitGroup[]) => void = () => undefined;
    search.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    search.mockResolvedValueOnce([PEOPLE]);
    show();
    await find();
    type('selma');
    await wait();
    await act(async () => late([COURSES]));
    expect(screen.queryByRole('group', { name: 'Courses' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Selma Berg' })).toBeTruthy();
  });

  it('say so when there are none, and go when the field is emptied', async () => {
    search.mockResolvedValue([]);
    show();
    await find('zzz');
    expect(screen.getByText('Nothing found for \u201czzz\u201d.')).toBeTruthy();
    key('Escape');
    expect(isOpen()).toBe(true);
    expect(screen.queryByText(/Nothing found/)).toBeNull();
  });

  it('show what was found when a list failed, and try again', async () => {
    search.mockResolvedValueOnce([PEOPLE, { kind: 'groups', hits: [], more: null, failed: true }]);
    show();
    await find();
    expect(screen.getByRole('alert').textContent).toContain('Not everything could be searched.');
    expect(screen.getByRole('option', { name: 'Selma Berg' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Groups' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait();
    expect(search).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('say so when nothing could be asked', async () => {
    search.mockRejectedValueOnce(new Error('offline'));
    show();
    await find();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/Nothing found/)).toBeNull();
  });
});
