import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { CourseCard } from '../../_course/model';
import { defaultPictureOf } from '../../_cover/picture';
import { CoursesScreen } from '../CoursesScreen';
import type { ListState } from '../list-state';
import type { ListView } from '../load';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses',
}));

vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [
    { name: 'two-people-plans', src: '/one.webp', shows: 'Photo one' },
    { name: 'desk-forest', src: '/two.webp', shows: 'Photo two' },
    { name: 'notebook-window', src: '/three.webp', shows: 'Photo three' },
    { name: 'team-table', src: '/four.webp', shows: 'Photo four' },
    { name: 'two-people-notes', src: '/five.webp', shows: 'Photo five' },
  ],
}));

const OWN_PICTURE = 'https://images.example.org/price.webp';
const FIRST: ListState = {
  q: null,
  status: null,
  type: null,
  category: null,
  after: null,
  page: null,
  size: 25,
  look: 'cards',
};
const PRICE: CourseCard = {
  id: '22222222-2222-4222-8222-222222222201',
  title: 'Handling price objections',
  kind: 'link',
  state: 'published',
  changed: '2026-11-01T20:00:00.000Z',
  thumbnailUrl: OWN_PICTURE,
  coverPhoto: null,
  coverVersion: null,
};
const OLD: CourseCard = {
  ...PRICE,
  id: '22222222-2222-4222-8222-222222222202',
  title: 'Old induction',
  kind: null,
  state: 'no_content',
  thumbnailUrl: null,
};

type Courses = Extract<ListView, { kind: 'courses' }>;
const view = (changes: Partial<Courses> = {}): Courses => ({
  kind: 'courses',
  state: FIRST,
  courses: [PRICE, OLD],
  next: null,
  recovered: false,
  categories: [],
  sections: null,
  ...changes,
});
const show = (shown: ListView, refusedSearch = false) =>
  renderInTheme(<CoursesScreen view={shown} refusedSearch={refusedSearch} />);
const showOwn = (shown: ListView) => renderInTheme(<CoursesScreen area="own" view={shown} />);
const grid = () => within(screen.getByRole('list', { name: 'Courses' }));

beforeEach(() => {
  Object.values(router).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the courses list', () => {
  it('shows each course as a card with its type, and marks a draft', () => {
    show(view());
    const link = grid().getByRole('link', { name: /Handling price objections/ });
    expect(link.getAttribute('href')).toBe(`/admin/courses/${PRICE.id}`);
    expect(link.textContent).toMatch(/Web page\s*$/);
    expect(grid().getByRole('link', { name: /Old induction/ }).textContent).toContain(
      'No content yet Draft',
    );
  });

  it('adds the numbers to the cards when they come, and keeps them while the next are read', async () => {
    const counts = Promise.resolve(new Map([[PRICE.id, { learners: 12, completed: 6 }]]));
    const { rerender } = show(view({ counts }));
    const card = () => grid().getByRole('link', { name: /Handling price objections/ });
    expect(card().textContent).not.toContain('learners');
    await waitFor(() => expect(card().textContent).toMatch(/Web page · 12\slearners\s+50%\sdone$/));
    rerender(<CoursesScreen view={view({ counts: new Promise(() => undefined) })} />);
    expect(card().textContent).toContain('done');
  });

  it('shows the cards without numbers when these cannot be read', async () => {
    show(view({ counts: Promise.reject(new Error('gone')) }));
    await waitFor(() => expect(grid().getAllByRole('link')).toHaveLength(2));
    expect(grid().queryByText(/done/)).toBeNull();
  });

  it('clears the numbers when the refreshed list omits them and ignores an earlier answer', async () => {
    const counts = new Map([[PRICE.id, { learners: 12, completed: 6 }]]);
    const { rerender } = show(view({ counts: Promise.resolve(counts) }));
    await screen.findByText(/12\s+learners/);

    const first = Promise.withResolvers<typeof counts>();
    rerender(<CoursesScreen view={view({ counts: first.promise })} />);
    expect(screen.queryByText(/12\s+learners/)).toBeTruthy();
    rerender(<CoursesScreen view={view()} />);
    expect(grid().queryAllByText(/learners|done/)).toHaveLength(0);

    const next = Promise.withResolvers<typeof counts>();
    rerender(<CoursesScreen view={view({ counts: next.promise })} />);
    expect(grid().queryAllByText(/learners|done/)).toHaveLength(0);
    await act(async () => first.resolve(counts));
    expect(grid().queryAllByText(/learners|done/)).toHaveLength(0);
    await act(async () => next.resolve(new Map([[PRICE.id, { learners: 4, completed: 1 }]])));
    expect(screen.getByText(/4\s+learners/)).toBeTruthy();
  });

  it('clears the former numbers if the next request is rejected', async () => {
    const counts = Promise.resolve(new Map([[PRICE.id, { learners: 12, completed: 6 }]]));
    const { rerender } = show(view({ counts }));
    await screen.findByText(/12\s+learners/);

    rerender(<CoursesScreen view={view({ counts: Promise.reject(new Error('gone')) })} />);
    await waitFor(() => expect(grid().queryAllByText(/learners|done/)).toHaveLength(0));
  });

  it('shows them as rows when asked, with the date each last changed', async () => {
    const { rerender } = show(view());
    expect(screen.queryByRole('combobox', { name: 'Type' })).toBeNull();
    const look = within(screen.getByRole('group', { name: 'Show courses as' }));
    expect(look.getByRole('button', { name: 'Cards', pressed: true })).toBeTruthy();
    await userEvent.click(look.getByRole('button', { name: 'List' }));
    expect(router.replace).toHaveBeenLastCalledWith('/admin/courses?view=list', { scroll: false });
    rerender(<CoursesScreen view={view({ state: { ...FIRST, look: 'list' } })} />);
    const row = within(screen.getByRole('row', { name: /Handling price objections/ }));
    expect(row.getByRole('link').getAttribute('href')).toBe(`/admin/courses/${PRICE.id}`);
  });

  it('says in a row on which day of the reader’s own a course changed', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T10:00:00.000Z') });
    show(view({ state: { ...FIRST, look: 'list' } }));
    const row = within(screen.getByRole('row', { name: /Handling price objections/ }));
    expect(row.getByText('2 Nov')).toBeTruthy();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('says on a card and in a row that learners do not see a draft', async () => {
    const waiting = { learners: 2, completed: 0 };
    const courses = [PRICE, { ...OLD, counts: waiting }];
    const { rerender } = show(view({ counts: Promise.resolve(new Map([[OLD.id, waiting]])) }));
    const card = grid().getByRole('link', { name: /Old induction/ });
    await waitFor(() => expect(card.textContent).toMatch(/Not visible to 2\slearners\s*Draft$/));
    rerender(<CoursesScreen view={view({ courses, state: { ...FIRST, look: 'list' } })} />);
    const row = within(screen.getByRole('row', { name: /Old induction/ }));
    expect(row.getByText('Not visible to 2 learners')).toBeTruthy();
    expect(screen.getByText('No content yet • Draft • Not visible to 2 learners')).toBeTruthy();
  });

  it('draws each card with its picture: the course’s own, else the default one of its name', () => {
    show(view());
    const pictureOn = (name: RegExp) =>
      grid().getByRole('link', { name }).querySelector('img')?.getAttribute('src');
    expect(pictureOn(/Handling price objections/)).toBe(OWN_PICTURE);
    expect(pictureOn(/Old induction/)).toBe(defaultPictureOf(OLD.title));
  });

  it('draws the same pictures in the rows', () => {
    show(view({ state: { ...FIRST, look: 'list' } }));
    const pictureIn = (name: RegExp) =>
      screen.getByRole('row', { name }).querySelector('img')?.getAttribute('src');
    expect(pictureIn(/Handling price objections/)).toBe(OWN_PICTURE);
    expect(pictureIn(/Old induction/)).toBe(defaultPictureOf(OLD.title));
  });

  it('offers a new course from the heading', async () => {
    show(view());
    expect(screen.getByRole('heading', { level: 1, name: 'Your courses' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'New course' }));
    expect(router.push).toHaveBeenCalledWith('/admin/courses/new');
  });

  it('says what to do when there are no courses yet', () => {
    show(view({ courses: [] }));
    expect(screen.getByText('No courses yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New course' })).toBeTruthy();
  });

  it('says nothing matches a search, and offers to clear it', () => {
    show(view({ courses: [], state: { ...FIRST, q: 'zzz' } }));
    expect(screen.getByText('No courses match')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Clear search and filters' }).getAttribute('href'),
    ).toBe('/admin/courses');
  });

  it('searches from the first page, without a history entry per letter', async () => {
    show(view({ state: { ...FIRST, after: 'c1' } }));
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search courses by title' }),
      'price{Enter}',
    );
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenLastCalledWith('/admin/courses?q=price', { scroll: false });
  });

  it('filters by status', async () => {
    show(view());
    await userEvent.click(screen.getByRole('combobox', { name: 'Status' }));
    await userEvent.click(screen.getByRole('option', { name: 'Draft' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?status=draft', { scroll: false });
  });

  it.each(['library', 'own'] as const)(
    'leads to the deleted ones, with the search (%s)',
    async (area) => {
      renderInTheme(<CoursesScreen area={area} view={view({ state: { ...FIRST, q: 'price' } })} />);
      await userEvent.click(screen.getByRole('combobox', { name: 'Status' }));
      await userEvent.click(screen.getByRole('option', { name: 'Deleted' }));
      expect(router.push).toHaveBeenLastCalledWith('/admin/courses/deleted?q=price');
    },
  );

  it('has no way to them in the progress report', async () => {
    renderInTheme(<CoursesScreen area="progress" view={view()} />);
    await userEvent.click(screen.getByRole('combobox', { name: 'Status' }));
    expect(screen.queryByRole('option', { name: 'Deleted' })).toBeNull();
  });

  it('groups the courses by category, each with the way to the rest', () => {
    const sections = [
      { category: 'Sales', count: 9, courses: [PRICE] },
      { category: null, count: 1, courses: [OLD] },
    ];
    show(view({ categories: ['Sales'], sections }));
    const sales = within(screen.getByRole('region', { name: 'Sales' }));
    expect(sales.getByText('9 courses')).toBeTruthy();
    expect(sales.getByRole('link', { name: 'See all: Sales' }).getAttribute('href')).toBe(
      '/admin/courses?category=Sales',
    );
    const others = within(screen.getByRole('region', { name: 'Other courses' }));
    expect(others.getByText('1 course')).toBeTruthy();
    expect(others.queryByRole('link', { name: /See all/ })).toBeNull();
  });

  it('leads to assigning a whole category, for a person who may', async () => {
    const sections = [{ category: 'Sales & more', count: 1, courses: [PRICE] }];
    const shown = view({ categories: ['Sales & more'], sections });
    const { rerender } = show(shown);
    expect(screen.queryByRole('button', { name: 'Assign Sales & more' })).toBeNull();
    rerender(<CoursesScreen view={shown} mayAssign />);
    await userEvent.click(screen.getByRole('button', { name: 'Assign Sales & more' }));
    expect(router.push).toHaveBeenLastCalledWith(
      '/admin/courses/categories?category=Sales+%26+more',
    );
  });

  it('narrows to one category, and back to all', async () => {
    const { rerender } = show(view({ categories: ['Sales', 'all'] }));
    await userEvent.click(screen.getByRole('button', { name: 'all' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?category=all', { scroll: false });
    const state = { ...FIRST, category: 'sales' };
    rerender(<CoursesScreen view={view({ categories: ['Sales', 'all'], state })} />);
    expect(screen.getByRole('button', { name: 'Sales', pressed: true })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses', { scroll: false });
  });

  it('offers a shared parent once and keeps the search when choosing it by keyboard', async () => {
    const categories = ['Sales / East', 'sales / West', 'Salesforce / East'];
    const state = { ...FIRST, q: 'price', after: 'c1', page: 2 };
    const { rerender } = show(view({ categories, state }));
    const parent = screen.getByRole('button', { name: /^sales$/i });
    parent.focus();
    await userEvent.keyboard('{Enter}');
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?q=price&category=Sales', {
      scroll: false,
    });
    const selected = { ...FIRST, category: 'SALES' };
    rerender(<CoursesScreen view={view({ categories, state: selected })} />);
    expect(screen.getByRole('button', { name: 'Sales', pressed: true })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Sales / East' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?category=Sales+%2F+East', {
      scroll: false,
    });
  });

  it('shows intermediate categories in More and leaves ordinary slashes alone', async () => {
    const categories = ['A/B', 'B', 'C', 'D', 'Sales', 'Sales / North / Field'];
    show(view({ categories }));
    expect(screen.getByRole('button', { name: 'A/B' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'A' })).toBeNull();
    await userEvent.click(screen.getByLabelText('More categories'));
    await userEvent.click(await screen.findByRole('option', { name: 'Sales / North' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?category=Sales+%2F+North', {
      scroll: false,
    });
  });

  it('keeps four categories in the row, and the rest in a menu', async () => {
    const categories = ['A', 'B', 'C', 'D', 'E', 'F'];
    const { rerender } = show(view({ categories }));
    expect(screen.getByRole('button', { name: 'D' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'E' })).toBeNull();
    await userEvent.click(screen.getByLabelText('More categories'));
    await userEvent.click(await screen.findByRole('option', { name: 'F' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses?category=F', { scroll: false });
    const state = { ...FIRST, category: 'F' };
    rerender(<CoursesScreen view={view({ categories, state })} />);
    expect(screen.getByLabelText('More categories').textContent).toContain('F');
  });

  it('shows a fifth category itself, not a menu with one entry', () => {
    show(view({ categories: ['A', 'B', 'C', 'D', 'E'] }));
    expect(screen.getByRole('button', { name: 'E' })).toBeTruthy();
    expect(screen.queryByLabelText('More categories')).toBeNull();
  });

  it('goes back to all from the courses without a category', async () => {
    show(view({ state: { ...FIRST, category: '' }, categories: ['Sales'] }));
    const all = screen.getByRole('button', { name: 'All' });
    expect(all.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(all);
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses', { scroll: false });
  });

  it('offers the first page to a saved link that says no page, and does not guess one', async () => {
    show(view({ state: { ...FIRST, after: 'n9' }, total: 60 }));
    expect(screen.getByText('2 courses on this page')).toBeTruthy();
    expect(screen.queryByText(/^Page \d/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'First page' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses', { scroll: false });
  });

  it('says when a stale page or a refused search was replaced', () => {
    show(view({ recovered: true }), true);
    expect(screen.getByText(/no longer exists, so this is the first page/)).toBeTruthy();
    expect(screen.getByText(/That search is too long/)).toBeTruthy();
  });

  it.each(['library', 'own'] as const)(
    'says once that a course was deleted, and where it is now (%s)',
    (area) => {
      const replace = vi.spyOn(window.history, 'replaceState');
      renderInTheme(<CoursesScreen area={area} view={view()} deleted />);
      const said = within(screen.getByRole('status'));
      expect(said.getByText(/You can restore it for 30 days/)).toBeTruthy();
      expect(said.getByRole('link', { name: 'See deleted courses' }).getAttribute('href')).toBe(
        '/admin/courses/deleted',
      );
      const base = area === 'own' ? '/admin/courses/library/own' : '/admin/courses';
      expect(replace).toHaveBeenCalledWith(null, '', base);
      replace.mockRestore();
    },
  );

  it('shows why there is no list, with a reference for a failure', () => {
    show({ kind: 'problem', state: FIRST, problem: { kind: 'error', requestId: 'req-1' } });
    expect(screen.getByText('Courses could not be shown')).toBeTruthy();
    expect(screen.getByText('req-1')).toBeTruthy();
  });

  it('empties the search box when a link clears the search', () => {
    const { rerender } = show(view({ state: { ...FIRST, q: 'price' } }));
    const box = screen.getByRole<HTMLInputElement>('searchbox', {
      name: 'Search courses by title',
    });
    expect(box.value).toBe('price');
    rerender(<CoursesScreen view={view()} />);
    expect(box.value).toBe('');
  });

  it('lists courses to a progress reader without a way to add or change one', () => {
    renderInTheme(
      <CoursesScreen
        area="progress"
        view={view({ courses: [{ ...PRICE, kind: null, changed: null }] })}
      />,
    );
    expect(screen.queryByRole('button', { name: 'New course' })).toBeNull();
    expect(grid().getByRole('link').getAttribute('href')).toBe(
      `/admin/analytics/${PRICE.id}?course=Handling+price+objections`,
    );
  });
});

describe('the courses that are assigned on their own', () => {
  const OWN = '/admin/courses/library/own';

  it('are a filter of the library, and open on their own pages', () => {
    showOwn(view());
    expect(screen.getByRole('heading', { level: 1, name: 'Library' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'On their own', pressed: true })).toBeTruthy();
    expect(grid().getAllByRole('link')[0]?.getAttribute('href')).toBe(`/admin/courses/${PRICE.id}`);
    expect(screen.queryByRole('button', { name: 'New course' })).toBeNull();
  });

  it('lead back to the rest of the library, with the search that is on', async () => {
    const { rerender } = showOwn(view());
    await userEvent.click(screen.getByRole('button', { name: 'Videos' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses/library?type=video');
    rerender(<CoursesScreen area="own" view={view({ state: { ...FIRST, q: 'price' } })} />);
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(router.push).toHaveBeenLastCalledWith('/admin/courses/library?q=price');
  });

  it('are filtered by type, where a page is called a web page as everywhere else', async () => {
    showOwn(view());
    await userEvent.click(screen.getByRole('combobox', { name: 'Type' }));
    expect(screen.queryByRole('option', { name: 'Link' })).toBeNull();
    await userEvent.click(screen.getByRole('option', { name: 'Web page' }));
    expect(router.push).toHaveBeenLastCalledWith(`${OWN}?type=link`, { scroll: false });
  });

  it('show the type an address asks for, with no dialog in between', () => {
    showOwn(view({ state: { ...FIRST, type: 'video' } }));
    expect(screen.getByRole('combobox', { name: 'Type' }).textContent).toContain('Video');
    expect(screen.queryByRole('button', { name: /Filters|View/ })).toBeNull();
  });

  it('say so when there are none', () => {
    showOwn(view({ courses: [] }));
    expect(screen.getByText('Nothing is assigned on its own')).toBeTruthy();
  });
});

describe('a page of the list that has nothing on it', () => {
  const emptied = view({ courses: [], state: { ...FIRST, q: 'price', after: 'c2' } });

  it('says the page is empty, not that nothing matches, and leads to the first page', () => {
    show(emptied);
    expect(screen.getByText('This page is empty')).toBeTruthy();
    expect(screen.queryByText('No courses match')).toBeNull();
    const back = screen.getByRole('link', { name: 'Go to the first page' });
    expect(back.getAttribute('href')).toBe('/admin/courses?q=price');
  });

  it('does not say there are no courses yet', () => {
    show(view({ courses: [], state: { ...FIRST, after: 'c2' } }));
    expect(screen.queryByText('No courses yet')).toBeNull();
    expect(screen.getByText('This page is empty')).toBeTruthy();
  });
});
