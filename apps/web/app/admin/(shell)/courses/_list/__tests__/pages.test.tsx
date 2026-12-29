import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { CourseCard } from '../../_course/model';
import { CoursesScreen, type CoursesScreenProps } from '../CoursesScreen';
import { parseListState } from '../list-state';
import type { ListView } from '../load';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses',
}));

const PAGE = 25;
const courses = Array.from({ length: PAGE }, (_, index): CourseCard => {
  const number = String(index + 1).padStart(2, '0');
  return {
    id: `22222222-2222-4222-8222-2222222222${number}`,
    title: `Course ${number}`,
    kind: null,
    state: 'published',
    changed: '2026-11-01T20:00:00.000Z',
    thumbnailUrl: null,
    coverPhoto: null,
    coverVersion: null,
  };
});

type Courses = Extract<ListView, { kind: 'courses' }>;
const FIRST: Courses = {
  kind: 'courses',
  state: parseListState({}),
  courses,
  next: 'c2',
  total: 144,
  recovered: false,
  categories: [],
  sections: null,
};
const SECOND: Courses = {
  ...FIRST,
  state: parseListState({ q: 'price', status: 'draft', after: 'c2', page: '2' }),
  next: 'c3',
};
const show = (view: Courses, area: CoursesScreenProps['area'] = 'library') =>
  renderInTheme(<CoursesScreen view={view} area={area} />);
const foot = () => screen.getByRole('navigation', { name: 'Pages of courses' });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  Object.values(router).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('the foot of the list of courses', () => {
  it.each(['library', 'own'] as const)('says which these are, of how many (%s)', (area) => {
    show(FIRST, area);
    expect(foot().textContent).toContain('Showing 1\u201325 of 144');
    expect(foot().textContent).toContain('Page 1 of 6');
  });

  it('turns the page and keeps the search and the filters', async () => {
    show(FIRST);
    await press('Next page');
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?after=c2&page=2', {
      scroll: false,
    });
    cleanup();
    show(SECOND);
    expect(foot().textContent).toContain('Page 2 of 6');
    await press('Next page');
    expect(router.push).toHaveBeenLastCalledWith(
      '/admin/courses?q=price&status=draft&after=c3&page=3',
      { scroll: false },
    );
  });

  it('starts at the first page with another size, of the same search and filters', async () => {
    show(SECOND);
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }));
    await userEvent.click(screen.getByRole('option', { name: '100' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?q=price&status=draft&size=100', {
      scroll: false,
    });
  });

  it('goes back to the first page when a filter changes, and keeps the size', async () => {
    show({ ...SECOND, state: { ...SECOND.state, size: 50 } });
    await userEvent.click(screen.getByRole('combobox', { name: 'Status' }));
    await userEvent.click(screen.getByRole('option', { name: 'Published' }));
    expect(router.push).toHaveBeenLastCalledWith(
      '/admin/courses?q=price&status=published&size=50',
      { scroll: false },
    );
  });

  it('says no total when the API gave none', () => {
    show({ ...FIRST, total: undefined });
    expect(foot().textContent).toContain('Showing 1\u201325');
    expect(foot().textContent).not.toContain(' of ');
  });

  it.each(['cards', 'list'] as const)(
    'starts at the new courses after a turn (%s)',
    async (look) => {
      const { rerender } = show({ ...FIRST, state: { ...FIRST.state, look } });
      await press('Next page');
      rerender(<CoursesScreen view={{ ...SECOND, state: { ...SECOND.state, look } }} />);
      const [rows] = look === 'cards' ? screen.getAllByRole('list', { name: 'Courses' }) : [];
      expect(document.activeElement).toBe(rows ?? screen.getByRole('table').closest('[tabindex]'));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    },
  );

  it('is not there when nothing is listed', () => {
    show({ ...FIRST, courses: [], next: null, total: 0 });
    expect(screen.queryByRole('navigation', { name: 'Pages of courses' })).toBeNull();
  });
});

describe('the ways beside the heading', () => {
  // The menu is there on a phone only, so it is hidden here.
  const hidden = { hidden: true };
  const assign = () =>
    screen.queryAllByRole('button', { name: /Assign from a|More for courses/, ...hidden });

  it('lead to a new course, and to assigning many for a person who may', async () => {
    renderInTheme(<CoursesScreen view={FIRST} mayAssign />);
    await press('New course');
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses/new');
    await press('Assign from a spreadsheet');
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses/assign');
    await userEvent.click(screen.getByRole('button', { name: 'More for courses', ...hidden }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Assign from a spreadsheet' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses/assign');
    expect(router.push).toHaveBeenCalledTimes(3);
  });

  it('do not offer to assign to a person who may not', () => {
    show(FIRST);
    expect(assign()).toEqual([]);
  });
});
