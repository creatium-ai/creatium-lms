import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import type { NumberedSearch } from '../../../../../_list/numbered-search';
import { GroupsScreen } from '../GroupsScreen';
import type { GroupRow, GroupsView } from '../load';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
const actions = vi.hoisted(() => ({ makeGroupAction: vi.fn() }));
vi.mock('../../_actions/actions', () => actions);
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/people/groups',
}));

const FIRST: NumberedSearch = { q: null, after: null, page: null, size: 50 };
const SALES: GroupRow = {
  id: '22222222-2222-4222-8222-222222222201',
  name: 'Field sales',
  source: 'manual',
  memberCount: 12,
};
const ENGINEERS: GroupRow = {
  id: '22222222-2222-4222-8222-222222222202',
  name: 'Engineering',
  source: 'scim',
  memberCount: 1,
};
type Rows = Extract<GroupsView, { kind: 'rows' }>;
const rows = (changes: Partial<Rows> = {}): Rows => ({
  kind: 'rows',
  state: FIRST,
  rows: [SALES, ENGINEERS],
  next: null,
  recovered: false,
  ...changes,
});
const DOWN = { kind: 'unavailable', reason: 'network' } as const;
const show = (view: GroupsView, canManage = true, more = {}) =>
  renderInTheme(<GroupsScreen view={view} canManage={canManage} {...more} />);
const list = () => within(screen.getByRole('list', { name: 'Groups' }));
const pages = () => screen.getByRole('navigation', { name: 'Pages of groups' });
const name = () => screen.getByRole('textbox', { name: 'Name' });

beforeEach(() => {
  Object.values(router).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the groups list', () => {
  it('is the Groups half of the People section', () => {
    show(rows());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('People');
    const sections = within(screen.getByRole('tablist', { name: 'People and groups' }));
    expect(sections.getByRole('tab', { name: 'Groups', selected: true })).toBeTruthy();
    expect(sections.getByRole('tab', { name: 'People' }).getAttribute('href')).toBe(
      '/admin/people',
    );
  });

  it('links each group, says who keeps it and how many people are in it', () => {
    show(rows());
    expect(
      list()
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([`/admin/people/groups/${SALES.id}`, `/admin/people/groups/${ENGINEERS.id}`]);
    expect(list().getByText('12 people · Made by hand')).toBeTruthy();
    expect(list().getByText('1 person · Kept by sync')).toBeTruthy();
  });

  it('offers a new group only to someone who may manage people', () => {
    show(rows(), false);
    expect(screen.queryByRole('button', { name: 'New group' })).toBeNull();
  });

  it('makes a group in a dialog and goes to it; a second time starts empty', async () => {
    actions.makeGroupAction.mockResolvedValue({ kind: 'created', id: SALES.id });
    show(rows());
    await userEvent.click(screen.getByRole('button', { name: 'New group' }));
    await userEvent.type(name(), 'Half typed');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'New group' }));
    expect((name() as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(name());
    await userEvent.type(name(), 'Night shift');
    await userEvent.click(screen.getByRole('button', { name: 'Make group' }));
    expect(actions.makeGroupAction).toHaveBeenCalledWith({
      name: 'Night shift',
      description: null,
      key: expect.any(String),
    });
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/admin/people/groups/${SALES.id}?created=1`),
    );
  });

  it('searches the groups by name as the address', async () => {
    show(rows());
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search groups by name' }),
      'sal{Enter}',
    );
    expect(router.replace).toHaveBeenCalledWith('/admin/people/groups?q=sal', { scroll: false });
  });

  it('says which groups these are, of how many, and goes to the next page', async () => {
    show(rows({ next: 'c2', total: 120 }));
    expect(pages().textContent).toContain('of 120');
    expect(pages().textContent).toContain('Page 1 of 3');
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(router.push).toHaveBeenCalledWith('/admin/people/groups?after=c2&page=2', {
      scroll: false,
    });
  });

  it('works when the groups were not counted', async () => {
    show(rows({ next: 'c2' }));
    expect(pages().textContent).toMatch(/Showing 1\u20132(?! of)/);
    expect(screen.getByRole('combobox', { name: 'Rows per page' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(router.push).toHaveBeenCalled();
  });
});

describe('when there are no groups to show', () => {
  it('says there are none yet, with nothing to search', () => {
    show(rows({ rows: [] }));
    expect(screen.getByText('No groups yet')).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'New group' })).toBeTruthy();
  });

  it('repeats a search that matched nothing, and offers to clear it', () => {
    show(rows({ rows: [], state: { ...FIRST, q: 'zzz', size: 25 } }));
    expect(screen.getByText('No groups match that search')).toBeTruthy();
    expect(screen.getByText(/Nothing was found for “zzz”/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Clear search' }).getAttribute('href')).toBe(
      '/admin/people/groups?size=25',
    );
  });

  it('says why the list could not be loaded, with a way to try again', () => {
    show({ kind: 'problem', state: FIRST, problem: DOWN });
    const reason = within(screen.getByRole('alert'));
    expect(reason.getByText('We could not reach the server')).toBeTruthy();
    expect(reason.getByText(/The groups could not be loaded/)).toBeTruthy();
    expect(screen.queryByText(/groups? shown/)).toBeNull();
  });

  it('keeps what was typed, and focus, when the answer is a failure', async () => {
    const { rerender } = show(rows());
    const search = screen.getByRole('searchbox') as HTMLInputElement;
    await userEvent.type(search, 'sal');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    await userEvent.type(search, 'es');
    const view = { kind: 'problem', state: { ...FIRST, q: 'sal' }, problem: DOWN } as const;
    rerender(<GroupsScreen view={view} canManage />);
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('sales');
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });

  it('has nothing to search once access is gone', () => {
    show({ kind: 'problem', state: FIRST, problem: { kind: 'forbidden' } });
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('says a deleted group is gone, once', () => {
    show(rows(), true, { deleted: true });
    expect(screen.getByText('The group was deleted. Its people were not.')).toBeTruthy();
  });
});
