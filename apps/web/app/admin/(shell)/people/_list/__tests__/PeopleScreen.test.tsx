import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_FACTS } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import type { InviteSetup } from '../../_invite/setup';
import type { ListState } from '../list-state';
import type { ListProblem, ListView, PersonRow } from '../load';
import { PeopleScreen } from '../PeopleScreen';
import { rememberPage, TRAIL_KEY } from '../trail';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/people',
}));
vi.mock('../../_actions/invite-actions', () => ({
  invitePeopleAction: vi.fn(),
  resendInviteAction: vi.fn(),
  cancelInviteAction: vi.fn(),
}));
vi.mock('../../../roles/_actions/actions', () => ({ findUnitsAction: vi.fn() }));

const NO_SCROLL = { scroll: false };
const FIRST: ListState = { q: null, status: null, role: null, after: null };
const ASHA: PersonRow = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'Asha Rao',
  email: 'asha.rao@example.org',
  status: 'active',
  roles: ['admin', 'author'],
  invite: null,
  ...NO_FACTS,
};
const BEN: PersonRow = {
  id: '11111111-1111-4111-8111-111111111102',
  name: null,
  email: 'ben.carter@example.org',
  status: 'invited',
  roles: [],
  invite: null,
  ...NO_FACTS,
};

type People = Extract<ListView, { kind: 'people' }>;
const people = (changes: Partial<People> = {}): People => ({
  kind: 'people',
  state: FIRST,
  people: [ASHA, BEN],
  next: null,
  recovered: false,
  ...changes,
});
const SETUP: InviteSetup = { roles: [], teams: 'unknown', mailReady: true };
const show = (view: ListView, canInvite = true) =>
  renderInTheme(<PeopleScreen title="People" view={view} invite={canInvite ? SETUP : null} />);
const list = () => within(screen.getByRole('table', { name: 'People' }));
const row = (name: RegExp) =>
  within(
    list()
      .getAllByRole('row')
      .find((item) => name.test(item.textContent ?? ''))!,
  );
const search = () => screen.getByRole('searchbox', { name: 'Search people by name or email' });
const typeSearch = async (text: string) => userEvent.type(search(), text);
const button = (name: string) => screen.getByRole('button', { name });
const filter = () => screen.getByRole('button', { name: /^Show: / });
const choices = () => screen.getAllByRole('menuitemradio');
const choose = async (option: string) => {
  await userEvent.click(filter());
  await userEvent.click(screen.getByRole('menuitemradio', { name: option }));
};

const scrolled = vi.fn();

beforeEach(() => {
  Object.values(router).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
  // jsdom lays nothing out and answers no media query.
  Element.prototype.scrollIntoView = scrolled.mockReset();
});
afterEach(cleanup);

describe('the people on a page', () => {
  it('says how the search works to screen readers only, not in a line under the field', () => {
    show(people());
    const hint = document.getElementById(search().getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toMatch(/^Searches as you type from 3 letters/);
    expect(getComputedStyle(hint as HTMLElement).position).toBe('absolute');
    expect(getComputedStyle(hint as HTMLElement).clipPath).toBe('inset(50%)');
  });

  it('names the page in its one heading', () => {
    show(people());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('People');
  });

  it('links each name to that person', () => {
    show(people());
    const hrefs = list()
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([`/admin/people/${ASHA.id}`, `/admin/people/${BEN.id}`]);
  });

  it('has four facts of a person at the most', () => {
    show(people());
    const headers = list().getAllByRole('columnheader');
    expect(headers.map((cell) => cell.textContent)).toEqual([
      'Name',
      'Role',
      'Team',
      'Last learned',
    ]);
  });

  it('cuts a long email where its room ends, not in the middle of a word', () => {
    show(people());
    expect(getComputedStyle(row(/Asha Rao/).getByText(ASHA.email))).toMatchObject({
      whiteSpace: 'nowrap',
      textOverflow: 'ellipsis',
    });
  });

  it('lists a person without a name by their email, said once', () => {
    show(people());
    expect(list().getByRole('link', { name: BEN.email })).toBeTruthy();
    expect(list().getAllByText(BEN.email)).toHaveLength(1);
  });

  it('is the People half of the section, with the groups one step away', () => {
    show(people());
    const tabs = within(screen.getByRole('tablist', { name: 'People and groups' }));
    expect(tabs.getByRole('tab', { name: 'People', selected: true })).toBeTruthy();
    expect(tabs.getByRole('tab', { name: 'Groups' }).getAttribute('href')).toBe(
      '/admin/people/groups',
    );
  });

  it('calls a person with no role a learner', () => {
    show(people());
    expect(row(/ben\.carter/).getByText('Learner')).toBeTruthy();
    expect(row(/ben\.carter/).queryByText('No roles')).toBeNull();
  });

  it('does not add learner to a person who holds a role', () => {
    show(people());
    expect(row(/Asha Rao/).getByText('Admin, Creator')).toBeTruthy();
    expect(row(/Asha Rao/).queryByText(/Learner/)).toBeNull();
  });

  it('says first the role the list was narrowed to', () => {
    show(people({ state: { ...FIRST, role: 'author' } }));
    expect(row(/Asha Rao/).getByText('Creator, Admin')).toBeTruthy();
  });

  it('says how many people the page shows, never a total', () => {
    show(people());
    expect(screen.getByText('2 people on this page')).toBeTruthy();
  });

  it('tells a screen reader how many people are shown', () => {
    show(people());
    expect(screen.getByText('2 people shown.').getAttribute('role')).toBe('status');
  });
});

describe('searching', () => {
  it('asks for the people once three letters are typed, back on the first page', async () => {
    show(people({ state: { ...FIRST, status: 'active', after: 'abc' } }));
    await typeSearch('rao');
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/admin/people?q=rao&status=active', NO_SCROLL),
    );
  });

  it('asks once for a word typed quickly, not once per letter', async () => {
    show(people());
    await typeSearch('raoul');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(router.replace.mock.calls).toEqual([['/admin/people?q=raoul', NO_SCROLL]]);
  });

  it('does not ask for one or two letters while typing', async () => {
    show(people());
    await typeSearch('ra');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('asks for one or two letters when Enter is pressed', async () => {
    show(people());
    await typeSearch('ra{Enter}');
    expect(router.replace).toHaveBeenCalledWith('/admin/people?q=ra', NO_SCROLL);
  });

  it('drops the search when the field is cleared', async () => {
    show(people({ state: { ...FIRST, q: 'rao' } }));
    await userEvent.clear(search());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/people', NO_SCROLL));
  });

  it('does not ask again for the search already shown', async () => {
    show(people({ state: { ...FIRST, q: 'rao' } }));
    await typeSearch('{Enter}');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('ignores spaces around the text', async () => {
    show(people());
    await typeSearch('  rao {Enter}');
    expect(router.replace).toHaveBeenCalledWith('/admin/people?q=rao', NO_SCROLL);
  });

  it('starts with the search from the address in the field', () => {
    show(people({ state: { ...FIRST, q: 'rao' } }));
    expect((search() as HTMLInputElement).value).toBe('rao');
  });

  it('shows a search that changed from outside, such as with Back', () => {
    const { rerender } = show(people({ state: { ...FIRST, q: 'rao' } }));
    rerender(<PeopleScreen title="People" view={people({ state: FIRST })} invite={SETUP} />);
    expect((search() as HTMLInputElement).value).toBe('');
  });

  it('never rewrites the field when an earlier search arrives under someone typing', async () => {
    const { rerender } = show(people());
    await typeSearch('rao');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    await typeSearch('u');
    rerender(
      <PeopleScreen
        title="People"
        view={people({ state: { ...FIRST, q: 'rao' } })}
        invite={SETUP}
      />,
    );
    expect((search() as HTMLInputElement).value).toBe('raou');
  });

  it('follows Back even while the field has focus, and keeps focus there', () => {
    const { rerender } = show(people({ state: { ...FIRST, q: 'rao' } }));
    search().focus();
    rerender(<PeopleScreen title="People" view={people({ state: FIRST })} invite={SETUP} />);
    expect((search() as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search());
  });

  it('turns tabs and line breaks in pasted text into spaces', async () => {
    show(people());
    await userEvent.click(search());
    await userEvent.paste('Ann\tSmith\n');
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/admin/people?q=Ann+Smith', NO_SCROLL),
    );
  });

  it('says when the search in the address could not be run, and shows everyone', () => {
    renderInTheme(<PeopleScreen title="People" view={people()} invite={SETUP} refusedSearch />);
    expect(
      screen.getByText(
        'That search could not be run, so everyone is shown. A search can be up to 100 characters.',
      ),
    ).toBeTruthy();
  });

  it('takes no more text than the API accepts', () => {
    show(people());
    expect(search().getAttribute('maxlength')).toBe('100');
  });
});

describe('filtering', () => {
  it('is one menu: everyone, each role a person can be given, then each status', async () => {
    show(people());
    expect(filter().textContent).toBe('Everyone');
    await userEvent.click(filter());
    expect(choices().map((option) => option.textContent)).toEqual([
      'Everyone',
      'Admins',
      'Creators',
      'Managers',
      'Learners',
      'Active',
      'Not signed in',
      'Deactivated',
    ]);
  });

  it('by status, back on the first page, as a step Back can undo', async () => {
    show(people({ state: { ...FIRST, q: 'rao', after: 'abc' } }));
    await choose('Not signed in');
    expect(router.push).toHaveBeenCalledWith('/admin/people?q=rao&status=invited', NO_SCROLL);
  });

  it('by role, which keeps the status', async () => {
    show(people({ state: { ...FIRST, status: 'invited' } }));
    await choose('Managers');
    expect(router.push).toHaveBeenCalledWith(
      '/admin/people?status=invited&role=manager',
      NO_SCROLL,
    );
  });

  it('says what was chosen, on its button and in the menu', async () => {
    show(people({ state: { ...FIRST, role: 'manager', status: 'invited' } }));
    expect(filter().textContent).toBe('Managers, not signed in');
    await userEvent.click(filter());
    const chosen = choices().filter((option) => option.getAttribute('aria-checked') === 'true');
    expect(chosen.map((option) => option.textContent)).toEqual(['Managers', 'Not signed in']);
  });

  it.each([
    ['Managers', '/admin/people?status=invited'],
    ['Not signed in', '/admin/people?role=manager'],
  ])('lets go of only %s when that is chosen again', async (choice, left) => {
    show(people({ state: { ...FIRST, role: 'manager', status: 'invited' } }));
    await choose(choice);
    expect(router.push).toHaveBeenCalledWith(left, NO_SCROLL);
  });

  it('still names the auditors when the address asks for them', () => {
    show(people({ state: { ...FIRST, role: 'auditor' } }));
    expect(filter().textContent).toBe('Auditors');
  });

  it('drops both and keeps the search when everyone is chosen again', async () => {
    show(people({ state: { ...FIRST, q: 'rao', role: 'author', status: 'active' } }));
    await choose('Everyone');
    expect(router.push).toHaveBeenCalledWith('/admin/people?q=rao', NO_SCROLL);
  });

  it('builds a second quick change on the first, not on what is still shown', async () => {
    show(people());
    await typeSearch('rao');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    await choose('Not signed in');
    expect(router.push).toHaveBeenCalledWith('/admin/people?q=rao&status=invited', NO_SCROLL);
  });
});

describe('moving between pages', () => {
  const LATER = { ...FIRST, q: 'rao', after: 'B' };

  it('offers no page buttons when everything fits on one page', () => {
    show(people());
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  it('goes to the next page with the cursor the API gave', async () => {
    show(people({ next: 'A' }));
    await userEvent.click(button('Next'));
    expect(router.push).toHaveBeenCalledWith('/admin/people?after=A', NO_SCROLL);
  });

  it('cannot go back from the first page', () => {
    show(people({ next: 'A' }));
    expect((button('Previous') as HTMLButtonElement).disabled).toBe(true);
  });

  it('cannot go on from the last page', () => {
    show(people({ state: LATER }));
    expect((button('Next') as HTMLButtonElement).disabled).toBe(true);
  });

  it('goes back to the page this tab came from', async () => {
    const filters = '/admin/people?q=rao';
    const walked = rememberPage(rememberPage(null, { filters, after: null, next: 'A' }), {
      filters,
      after: 'A',
      next: 'B',
    });
    window.sessionStorage.setItem(TRAIL_KEY, walked ?? '');
    show(people({ state: LATER }));
    await userEvent.click(button('Previous'));
    expect(router.push).toHaveBeenCalledWith('/admin/people?q=rao&after=A', NO_SCROLL);
  });

  it('offers the first page when it does not know the page before, as after opening a link', async () => {
    show(people({ state: LATER }));
    await userEvent.click(button('First page'));
    expect(router.push).toHaveBeenCalledWith('/admin/people?q=rao', NO_SCROLL);
  });

  it('remembers each page shown, so the next one knows the way back', () => {
    show(people({ next: 'A' }));
    expect(window.sessionStorage.getItem(TRAIL_KEY)).toContain('"A"');
  });

  it('moves focus to the people after a page change', async () => {
    const { rerender } = show(people({ next: 'A' }));
    await userEvent.click(button('Next'));
    rerender(
      <PeopleScreen
        title="People"
        view={people({ state: { ...FIRST, after: 'A' } })}
        invite={SETUP}
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'People list' }));
  });

  it('brings the top of the people into view after a page change, and not after a search', async () => {
    const { rerender } = show(people({ next: 'A' }));
    await typeSearch('rao{Enter}');
    rerender(
      <PeopleScreen
        title="People"
        view={people({ state: { ...FIRST, q: 'rao' }, next: 'A' })}
        invite={SETUP}
      />,
    );
    expect(scrolled).not.toHaveBeenCalled();
    await userEvent.click(button('Next'));
    rerender(
      <PeopleScreen
        title="People"
        view={people({ state: { ...FIRST, q: 'rao', after: 'A' } })}
        invite={SETUP}
      />,
    );
    expect(scrolled.mock.contexts).toEqual([screen.getByRole('region', { name: 'People list' })]);
  });

  it('does not change page while another change is on its way', async () => {
    router.replace.mockReturnValue(new Promise(() => undefined));
    show(people({ next: 'A' }));
    await typeSearch('rao');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    await userEvent.click(button('Next'));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('shows no wait on Next while a search, not a page, is on its way', async () => {
    const { rerender } = show(people({ next: 'A' }));
    await userEvent.click(button('Next'));
    rerender(
      <PeopleScreen
        title="People"
        view={people({ state: { ...FIRST, after: 'A' }, next: 'B' })}
        invite={SETUP}
      />,
    );
    router.replace.mockReturnValue(new Promise(() => undefined));
    await typeSearch('rao');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(button('Next').getAttribute('aria-busy')).toBeNull();
  });

  it('does not move focus to the people when a search follows Next', async () => {
    router.push.mockReturnValue(new Promise(() => undefined));
    const { rerender } = show(people({ next: 'A' }));
    await userEvent.click(button('Next'));
    await typeSearch('rao{Enter}');
    rerender(
      <PeopleScreen
        title="People"
        view={people({ state: { ...FIRST, q: 'rao' } })}
        invite={SETUP}
      />,
    );
    expect(document.activeElement).toBe(search());
  });

  it('leaves focus in the search field when a search changes the people', async () => {
    const { rerender } = show(people());
    await typeSearch('rao{Enter}');
    rerender(
      <PeopleScreen
        title="People"
        view={people({ state: { ...FIRST, q: 'rao' } })}
        invite={SETUP}
      />,
    );
    expect(document.activeElement).toBe(search());
  });
});

describe('a page link that no longer works', () => {
  it('says the first page is shown instead', () => {
    show(people({ recovered: true }));
    const note = screen.getByText('That page link no longer works, so this is the first page.');
    expect(note.closest('[role="status"]')).not.toBeNull();
  });

  it('puts the address of the page shown in the address bar', () => {
    window.history.replaceState(null, '', '/admin/people?q=rao&after=gone');
    show(people({ recovered: true, state: { ...FIRST, q: 'rao' } }));
    expect(window.location.pathname + window.location.search).toBe('/admin/people?q=rao');
  });

  it('leaves the address alone otherwise', () => {
    window.history.replaceState(null, '', '/admin/people?q=rao&after=abc');
    show(people({ state: { ...FIRST, q: 'rao', after: 'abc' } }));
    expect(window.location.search).toBe('?q=rao&after=abc');
  });
});

describe('nothing to list', () => {
  const none = (state: ListState) => people({ people: [], state });
  const link = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

  it('says there are no people yet, with one way to invite someone', () => {
    show(none(FIRST));
    expect(screen.getByText('No people yet')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Invite people' })).toHaveLength(1);
  });

  it('has nothing to search or filter when there are no people yet', () => {
    show(none(FIRST));
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Show: / })).toBeNull();
  });

  it('keeps the search and filters when nothing matches them', () => {
    show(none({ ...FIRST, q: 'zzz' }));
    expect((search() as HTMLInputElement).value).toBe('zzz');
  });

  it('does not offer to add one to a person who may not', () => {
    show(none(FIRST), false);
    expect(screen.queryByRole('button', { name: 'Invite people' })).toBeNull();
  });

  it('says nothing matches a search, and offers to clear it', () => {
    show(none({ ...FIRST, q: 'zzz' }));
    expect(screen.getByText('No one matches that search')).toBeTruthy();
    expect(link('Show everyone')).toBe('/admin/people');
  });

  it.each<[string, Partial<ListState>]>([
    ['No managers yet', { role: 'manager' }],
    ['No learners yet', { role: 'none' }],
    ['Everyone has signed in', { status: 'invited' }],
    ['No one matches that', { role: 'manager', status: 'invited' }],
  ])('says %s, with the way back to everyone', (words, state) => {
    show(none({ ...FIRST, ...state }));
    expect(screen.getByText(words)).toBeTruthy();
    expect(link('Show everyone')).toBe('/admin/people');
  });

  it('offers the first page of the same search from a page past the end', () => {
    show(none({ ...FIRST, q: 'rao', after: 'abc' }));
    expect(screen.getByText('No more people')).toBeTruthy();
    expect(link('Go to the first page')).toBe('/admin/people?q=rao');
  });

  it('keeps the search and filters on screen', () => {
    show(none({ ...FIRST, q: 'zzz' }));
    expect((search() as HTMLInputElement).value).toBe('zzz');
  });
});

describe('the list could not be loaded', () => {
  const problem = (kind: ListProblem): ListView => ({
    kind: 'problem',
    state: FIRST,
    problem: kind,
  });

  it.each<[string, ListProblem, string]>([
    ['signed out meanwhile', { kind: 'session' }, 'Your sign-in has changed'],
    ['permission taken away', { kind: 'forbidden' }, 'You can no longer see people'],
    [
      'the sign-in server down',
      { kind: 'unavailable', reason: 'auth' },
      'The sign-in server is not answering',
    ],
    [
      'the API unreachable',
      { kind: 'unavailable', reason: 'network' },
      'We could not reach the server',
    ],
    ['an unexpected answer', { kind: 'error', requestId: null }, 'Something went wrong'],
  ])('%s: says so, keeps the page heading, and offers to try again', async (_name, kind, title) => {
    show(problem(kind));
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('People');
    fireEvent.click(button('Try again'));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('offers to clear a search the API refused, the one thing that helps', () => {
    show(problem({ kind: 'search' }));
    expect(screen.getByText('This search could not be run')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Clear search and filters' }).getAttribute('href'),
    ).toBe('/admin/people');
  });

  it('shows the reference of an unexpected answer, for support', () => {
    show(problem({ kind: 'error', requestId: 'req-7' }));
    expect(screen.getByText('req-7')).toBeTruthy();
    expect(button('Copy reference')).toBeTruthy();
  });

  it('keeps the search and filters when the people cannot be loaded', () => {
    show({ ...problem({ kind: 'unavailable', reason: 'network' }), state: { ...FIRST, q: 'rao' } });
    expect((search() as HTMLInputElement).value).toBe('rao');
    expect(filter()).toBeTruthy();
  });

  it('keeps letters typed since, and focus, when the answer is a failure', async () => {
    const { rerender } = show(people());
    await typeSearch('rao');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    await typeSearch('ul');
    const failed: ListView = {
      ...problem({ kind: 'unavailable', reason: 'network' }),
      state: { ...FIRST, q: 'rao' },
    };
    rerender(<PeopleScreen title="People" view={failed} invite={SETUP} />);
    expect((search() as HTMLInputElement).value).toBe('raoul');
    expect(document.activeElement).toBe(search());
  });

  it('says at once why the people are missing', () => {
    show(problem({ kind: 'unavailable', reason: 'network' }));
    expect(screen.getByRole('alert').textContent).toContain('We could not reach the server');
  });

  it('draws no people and no search once access is gone', () => {
    show(problem({ kind: 'forbidden' }));
    expect(screen.queryByRole('list', { name: 'People' })).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });
});

describe('inviting people, from the list', () => {
  it('leaves importing a file to a menu on a phone', async () => {
    show(people());
    // The width decides, so on a wide screen it is in the page and not drawn.
    const more = { name: 'More ways to add people', hidden: true };
    await userEvent.click(screen.getByRole('button', more));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Import CSV' }));
    expect(router.push).toHaveBeenCalledWith('/admin/people/import');
  });

  it('is offered to a person who may add people', () => {
    show(people());
    expect(screen.getByRole('button', { name: 'Invite people' })).toBeTruthy();
  });

  it('is not offered to a person who may only read', () => {
    show(people(), false);
    expect(screen.queryByRole('button', { name: 'Invite people' })).toBeNull();
  });
});

describe('the one way to bring people in', () => {
  const ways = () => screen.queryAllByRole('button', { name: /^(add a person|invite people)$/i });

  it('is the invite, alone, for a person who may invite', () => {
    show(people());
    expect(ways().map((button) => button.textContent)).toEqual(['Invite people']);
  });

  it('is not offered to a person who may only read', () => {
    show(people(), false);
    expect(ways()).toEqual([]);
  });
});
