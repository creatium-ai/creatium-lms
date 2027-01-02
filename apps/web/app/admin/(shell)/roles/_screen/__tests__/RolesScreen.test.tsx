import type { Person, Role } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lesserAdmin, personWith } from '../../../../../../test/me';
import { aListedPerson, aPerson, held } from '../../../../../../test/people';
import { matchFor } from '../../../../../../test/picker';
import { renderInTheme } from '../../../../../../test/render';
import { changePersonAction } from '../../../people/_actions/actions';
import { takeRoleQuestion } from '../../../people/_copy/take-role';
import type { Viewer } from '../../../people/_person/rules';
import { findPeopleAction } from '../../../people/_pick/actions';
import { reviewAdminAction } from '../../_actions/actions';
import type { RoleChoice, RolesState } from '../../_state/address';
import type { HoldersView, RolesView } from '../../_state/load';
import { RolesScreen } from '../RolesScreen';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../../people/_actions/actions', () => ({ changePersonAction: vi.fn() }));
vi.mock('../../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));
vi.mock('../../_actions/actions', () => ({
  findUnitsAction: vi.fn(),
  changeUnitRoleAction: vi.fn(),
  reviewAdminAction: vi.fn(),
}));

const viewerWith = (...roles: Role[]): Viewer => {
  const me = personWith(...roles);
  return { id: me.id, permissions: me.permissions };
};
const ADMIN = viewerWith('admin');
const LESSER: Viewer = lesserAdmin();
const AUTHOR_GRANT = crypto.randomUUID();
const AUTHOR = aPerson({ roles: [{ ...held('author'), manualGrant: AUTHOR_GRANT }] });
const SYNCED = aPerson({
  id: '11111111-1111-4111-8111-111111111102',
  displayName: 'Rosa Lind',
  email: 'rosa.lind@example.org',
  roles: [held('author', 'scim')],
});
const NEWCOMER = aPerson({
  id: '11111111-1111-4111-8111-111111111103',
  displayName: 'Tomas Berg',
  email: 'tomas.berg@example.org',
});

const counts = (author = 2) =>
  (['admin', 'author', 'manager', 'auditor'] as const).map((role) => ({
    role,
    count: role === 'author' ? author : 1,
    more: false,
  }));
const people = (...list: Person[]): HoldersView => ({
  kind: 'people',
  people: list.map((person) => aListedPerson(person)),
  next: null,
  recovered: false,
});
function rolesScreen(
  role: RoleChoice,
  holders: HoldersView,
  viewer: Viewer = ADMIN,
  after: string | null = null,
) {
  const state: RolesState = { role, after, unit: null };
  const view: RolesView = {
    state,
    counts: counts(),
    learners: { count: 100, more: true },
    holders,
    unit: null,
    noUnits: false,
  };
  return <RolesScreen view={view} viewer={viewer} />;
}
const show = (...args: Parameters<typeof rolesScreen>) => renderInTheme(rolesScreen(...args));
const click = (element: HTMLElement) => userEvent.click(element);
const clickAdminRemove = () =>
  click(screen.getByRole('button', { name: 'Remove the Admin role from Farid Haddad' }));
const confirmAdminRemove = async () =>
  click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove role' }),
  );
const ADMIN_HOLDER = aPerson({ roles: [held('admin')] });
const REVIEW = { admin: '11111111-1111-4111-8111-111111111107', itAdmin: null };
const reviewedAdmin = (pair = REVIEW) =>
  ({ kind: 'ready', pair, question: takeRoleQuestion(ADMIN_HOLDER, 'admin') }) as const;
/** Remove on the row of the one creator who holds the role by hand, and yes to the question. */
async function removeFarid(): Promise<void> {
  await click(screen.getByRole('button', { name: 'Remove the Creator role from Farid Haddad' }));
  const dialog = within(
    screen.getByRole('alertdialog', { name: 'Take the Creator role from Farid Haddad?' }),
  );
  await click(dialog.getByRole('button', { name: 'Remove role' }));
}
/** The announcement holding this text; a page may have other, empty ones. */
const answered = async (role: 'status' | 'alert', text: RegExp): Promise<HTMLElement> =>
  waitFor(() => {
    const match = screen.getAllByRole(role).find((node) => text.test(node.textContent ?? ''));
    if (!match) {
      throw new Error(`nothing says ${text}`);
    }
    return match;
  });

beforeEach(() => {
  vi.mocked(changePersonAction).mockReset();
  vi.mocked(findPeopleAction).mockReset();
  vi.mocked(reviewAdminAction).mockReset();
  Object.values(router).forEach((mock) => mock.mockReset());
});
afterEach(cleanup);

// jsdom knows no container widths, so it sees the narrow page, where the table is not drawn.
const HIDDEN = { hidden: true } as const;
const wideTable = () => screen.getByRole('table', { ...HIDDEN, name: 'Who can do what' });

describe('the role assignment report', () => {
  const name = 'Export all roles (CSV)';
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exports all roles by keyboard even when the selected role has no holders', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response('roles'));
    vi.stubGlobal('fetch', send);
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL() {
          return 'blob:roles';
        }
        static override revokeObjectURL() {
          return;
        }
      },
    );
    show('manager', people());
    screen.getByRole('button', { name }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(saved).toEqual([expect.stringMatching(/^role-assignments-[\d-]+\.csv$/)]),
    );
    expect(send.mock.calls).toEqual([['/admin/roles/export']]);
  });

  it('stays busy until the report is ready and allows a retry after a failure', async () => {
    let finish: (response: Response) => void = () => undefined;
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (finish = resolve)));
    show('author', people(AUTHOR));
    const button = screen.getByRole('button', { name });
    await click(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
    finish(new Response(null, { status: 400 }));
    expect(await answered('alert', /10,000 role assignments/)).toBeTruthy();
    await click(button);
    expect(screen.queryByRole('alert')).toBeNull();
    finish(new Response(null, { status: 403 }));
    expect(await answered('alert', /permission to export roles/)).toBeTruthy();
  });

  it('hides the report without permission to manage roles', () => {
    show('manager', people(), viewerWith('manager'));
    expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('the roles page', () => {
  it('heads the page as designed', () => {
    show('author', people(AUTHOR));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Roles');
  });

  it('shows how many hold each role under its name, and how many can learn', () => {
    show('author', people(AUTHOR));
    const table = within(wideTable());
    expect(table.getAllByRole('columnheader', HIDDEN).map((cell) => cell.textContent)).toEqual([
      'What they may do',
      'Learner 100+ people',
      'Manager 1 person',
      'Creator 2 people',
      'Admin 1 person',
      'Auditor 1 person',
    ]);
  });

  it('says of a holder who has yet to sign in what "Added" means', () => {
    show('author', people({ ...AUTHOR, status: 'invited' }, SYNCED));
    expect(screen.getByText('Added')).toBeTruthy();
    expect(screen.getAllByText('Has not signed in yet.')).toHaveLength(1);
  });

  it('ticks what each role may do, in words a screen reader says', () => {
    show('author', people(AUTHOR));
    const table = within(wideTable());
    const row = table.getByText('Add courses').closest('tr') as HTMLElement;
    expect(
      within(row)
        .getAllByRole('cell', HIDDEN)
        .map((cell) => cell.textContent),
    ).toEqual(['Add courses', '-No', '-No', 'Yes', 'Yes', '-No']);
  });

  it('says Read where a role only looks', () => {
    show('author', people(AUTHOR));
    const row = within(wideTable())
      .getByText('People, teams and roles')
      .closest('tr') as HTMLElement;
    const said = within(row)
      .getAllByRole('cell', HIDDEN)
      .map((cell) => cell.textContent);
    expect(said).toEqual(['People, teams and roles', '-No', 'Read', '-No', 'Yes', 'Read']);
  });

  it('offers each role once, with how many hold it, and marks the one that is picked', () => {
    show('author', people(AUTHOR));
    const cards = within(screen.getByRole('navigation', { name: 'Roles' })).getAllByRole('link');
    expect(cards.map((card) => card.textContent)).toEqual([
      'Admin1 person',
      'Creator2 people',
      'Manager1 person',
      'Learner100+ people',
      'Auditor1 person',
    ]);
    expect(cards.map((card) => card.getAttribute('aria-current'))).toEqual(
      cards.map((_, place) => (place === 1 ? 'true' : null)),
    );
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('keeps the pick in the address', () => {
    show('author', people(AUTHOR), ADMIN, 'c1');
    const cards = within(screen.getByRole('navigation', { name: 'Roles' }));
    expect(cards.getAllByRole('link').map((card) => card.getAttribute('href'))).toEqual([
      '/admin/roles',
      '/admin/roles?role=author',
      '/admin/roles?role=manager',
      '/admin/roles?role=none',
      '/admin/roles?role=auditor',
    ]);
  });

  it('says in one panel what the role is for, who has it and what they can do', () => {
    show('author', people(AUTHOR));
    const panel = within(screen.getByRole('region', { name: 'Creator' }));
    expect(panel.getByText('Makes and publishes courses.')).toBeTruthy();
    const who = within(panel.getByRole('region', { name: 'Who has it' }));
    expect(who.getByRole('link', { name: 'Farid Haddad' })).toBeTruthy();
    const can = within(panel.getByRole('region', { name: 'What they can do' }));
    expect(can.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      'Take courses',
      'Add courses',
    ]);
  });

  it('says Read for what a role only looks at', () => {
    show('manager', people());
    const can = within(screen.getByRole('region', { name: 'What they can do' }));
    expect(can.getByText('People, teams and roles').closest('li')?.textContent).toBe(
      'People, teams and rolesRead',
    );
  });

  it('lists the learners with nothing to give or to take', () => {
    show('none', people(NEWCOMER));
    const panel = within(screen.getByRole('region', { name: 'Learner' }));
    const list = within(panel.getByRole('list', { name: 'People with no role' }));
    expect(list.getByRole('link', { name: 'Tomas Berg' })).toBeTruthy();
    expect(panel.queryByRole('button')).toBeNull();
    expect(
      within(panel.getByRole('list', { name: 'What Learner may do' })).getAllByRole('listitem'),
    ).toHaveLength(1);
  });

  it('has the managers over a unit only where the managers are', () => {
    show('author', people(AUTHOR));
    expect(screen.queryByRole('region', { name: 'Managers over a unit' })).toBeNull();
    cleanup();
    show('manager', people());
    expect(screen.getByRole('region', { name: 'Managers over a unit' })).toBeTruthy();
  });
});

describe('who holds a role', () => {
  it('lists the holders with Remove only where the API would allow it', () => {
    show('author', people(AUTHOR, SYNCED));
    const list = within(screen.getByRole('list', { name: 'People with the Creator role' }));
    expect(list.getAllByRole('listitem')).toHaveLength(2);
    expect(
      list.getByRole('button', { name: 'Remove the Creator role from Farid Haddad' }),
    ).toBeTruthy();
    expect(list.queryByRole('button', { name: /from Rosa Lind/ })).toBeNull();
    expect(getComputedStyle(list.getByText('rosa.lind@example.org')).whiteSpace).toBe('nowrap');
    expect(list.getByText(/Given by your directory sync/)).toBeTruthy();
  });

  describe('a manager of one team', () => {
    const DOCKS = { id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a03', name: 'Docks' };
    const YARD = { id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a04', name: 'Yard' };
    const over = (total: number, ...items: (typeof DOCKS)[]) => ({
      unitRoles: [{ role: 'manager', items, total }],
    });
    const list = () => within(screen.getByRole('list', { name: 'People with the Manager role' }));

    it('is listed with the team, which leads to where its managers are changed', () => {
      show('manager', people({ ...NEWCOMER, ...over(1, DOCKS) }), ADMIN, 'c1');
      expect(list().getByRole('listitem').textContent).toContain('Manager of Docks');
      expect(list().getByRole('link', { name: 'Docks' }).getAttribute('href')).toBe(
        `/admin/roles?role=manager&after=c1&unit=${DOCKS.id}#managers-over-a-unit`,
      );
      expect(list().queryByRole('button')).toBeNull();
    });

    it('is told apart from a manager of everything, who can be one of a team as well', () => {
      const both = aPerson({ roles: [held('manager')] });
      show('manager', people({ ...both, ...over(1, DOCKS) }, { ...NEWCOMER, ...over(1, YARD) }));
      const [first, second] = list().getAllByRole('listitem') as [HTMLElement, HTMLElement];
      expect(first.textContent).toContain('Also manager of Docks');
      expect(within(first).getByRole('button', { name: /^Remove the Manager role/ })).toBeTruthy();
      expect(second.textContent).toContain('Manager of Yard');
      expect(within(second).queryByRole('button')).toBeNull();
    });

    it('has the first teams named and the others counted', () => {
      show('manager', people({ ...NEWCOMER, ...over(6, DOCKS, YARD) }));
      expect(list().getByText(/^Manager of/).textContent).toBe('Manager of Docks, Yard and 4 more');
    });

    it('is not told of under another role', () => {
      show('author', people({ ...AUTHOR, ...over(1, DOCKS) }));
      expect(screen.queryByText(/anager of/)).toBeNull();
    });
  });

  it('says so when no one holds the role', () => {
    show('manager', people());
    expect(screen.getByText('No one has the Manager role yet.')).toBeTruthy();
  });

  it('removes a role and says so where the row was', async () => {
    vi.mocked(changePersonAction).mockResolvedValue({ kind: 'done', person: aPerson() });
    show('author', people(AUTHOR));
    await removeFarid();
    expect(changePersonAction).toHaveBeenCalledWith(AUTHOR.id, {
      kind: 'remove_role',
      role: 'author',
      mode: 'reviewed',
      grant: AUTHOR_GRANT,
    });
    expect((await answered('status', /no longer has the Creator role/)).textContent).toBe(
      'Farid Haddad no longer has the Creator role.',
    );
    expect(router.refresh).toHaveBeenCalled();
  });

  it('keeps the holder and requests a fresh page after a stale confirmation', async () => {
    vi.mocked(changePersonAction).mockResolvedValue({
      kind: 'refused',
      reason: 'role_changed',
      person: AUTHOR,
    });
    show('author', people(AUTHOR));
    await removeFarid();
    expect(changePersonAction).toHaveBeenCalledWith(AUTHOR.id, {
      kind: 'remove_role',
      role: 'author',
      mode: 'reviewed',
      grant: AUTHOR_GRANT,
    });
    expect((await screen.findByRole('alert')).textContent).toContain('Review the role again');
    expect(screen.getByRole('link', { name: 'Farid Haddad' })).toBeTruthy();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('requests review even when an older holder page has no grant metadata', async () => {
    const person = aPerson({ roles: [held('author')] });
    vi.mocked(changePersonAction).mockResolvedValue({
      kind: 'refused',
      reason: 'role_changed',
      person,
    });
    show('author', people(person));
    await removeFarid();
    expect(changePersonAction).toHaveBeenCalledExactlyOnceWith(person.id, {
      kind: 'remove_role',
      role: 'author',
      mode: 'reviewed',
      grant: undefined,
    });
    expect((await screen.findByRole('alert')).textContent).toContain('Review the role again');
  });

  it('reads the combined Admin grants before opening confirmation and sends only the reviewed pair', async () => {
    const reply = Promise.withResolvers<ReturnType<typeof reviewedAdmin>>();
    vi.mocked(reviewAdminAction).mockReturnValue(reply.promise);
    vi.mocked(changePersonAction).mockResolvedValue({ kind: 'done', person: aPerson() });
    show('admin', people(ADMIN_HOLDER));
    await clickAdminRemove();
    expect(reviewAdminAction).toHaveBeenCalledExactlyOnceWith(ADMIN_HOLDER.id, ADMIN.id);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(changePersonAction).not.toHaveBeenCalled();
    const review = reviewedAdmin();
    await act(async () =>
      reply.resolve({
        ...review,
        question: takeRoleQuestion(
          { ...ADMIN_HOLDER, roles: [held('admin', 'manual', 'scim')] },
          'admin',
        ),
      }),
    );
    expect((await screen.findByRole('alertdialog')).textContent).toMatch(/will not take it away/);
    await confirmAdminRemove();
    expect(changePersonAction).toHaveBeenCalledExactlyOnceWith(ADMIN_HOLDER.id, {
      kind: 'remove_role',
      role: 'admin',
      mode: 'reviewed',
      adminGrantReview: REVIEW,
    });
  });

  it.each(['unavailable', 'blocked', 'gone'] as const)(
    'does not offer Admin confirmation when review is %s',
    async (kind) => {
      vi.mocked(reviewAdminAction).mockResolvedValue({ kind });
      show('admin', people(ADMIN_HOLDER));
      await clickAdminRemove();
      await screen.findByRole('alert');
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(changePersonAction).not.toHaveBeenCalled();
    },
  );

  it('ignores an old Admin review when the holder leaves the page', async () => {
    const reply = Promise.withResolvers<ReturnType<typeof reviewedAdmin>>();
    vi.mocked(reviewAdminAction).mockReturnValue(reply.promise);
    const { unmount } = show('admin', people(ADMIN_HOLDER));
    await clickAdminRemove();
    expect(reviewAdminAction).toHaveBeenCalledOnce();
    unmount();
    show('author', people(AUTHOR));
    await act(async () => reply.resolve(reviewedAdmin()));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(changePersonAction).not.toHaveBeenCalled();
  });

  it('opens only the latest Admin confirmation when another holder was chosen while reading', async () => {
    const first = Promise.withResolvers<ReturnType<typeof reviewedAdmin>>();
    const second = { ...ADMIN_HOLDER, id: NEWCOMER.id, displayName: NEWCOMER.displayName };
    vi.mocked(reviewAdminAction)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({
        ...reviewedAdmin(),
        question: takeRoleQuestion(second, 'admin'),
      });
    show('admin', people(ADMIN_HOLDER, second));
    await clickAdminRemove();
    await click(screen.getByRole('button', { name: 'Remove the Admin role from Tomas Berg' }));
    await screen.findByRole('alertdialog', { name: 'Take the Admin role from Tomas Berg?' });
    await act(async () => first.resolve(reviewedAdmin()));
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(screen.queryByText('Take the Admin role from Farid Haddad?')).toBeNull();
    expect(changePersonAction).not.toHaveBeenCalled();
  });

  it.each([
    { ...ADMIN, id: NEWCOMER.id },
    {
      ...ADMIN,
      permissions: ADMIN.permissions.filter((permission) => permission !== 'people.manage'),
    },
  ])('closes an open Admin confirmation when the viewer changes', async (viewer) => {
    vi.mocked(reviewAdminAction).mockResolvedValue(reviewedAdmin());
    const holders = people(ADMIN_HOLDER);
    const { rerender } = show('admin', holders);
    await clickAdminRemove();
    await screen.findByRole('alertdialog');
    rerender(rolesScreen('admin', holders, viewer));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(changePersonAction).not.toHaveBeenCalled();
  });

  it('keeps the Admin holder after a conflict and requires a fresh review before another write', async () => {
    const latest = { ...REVIEW, admin: '11111111-1111-4111-8111-111111111108' };
    vi.mocked(reviewAdminAction)
      .mockResolvedValueOnce(reviewedAdmin())
      .mockResolvedValueOnce(reviewedAdmin(latest));
    vi.mocked(changePersonAction)
      .mockResolvedValueOnce({
        kind: 'refused',
        reason: 'admin_review_needed',
        person: ADMIN_HOLDER,
      })
      .mockResolvedValueOnce({ kind: 'done', person: aPerson() });
    show('admin', people(ADMIN_HOLDER));
    await clickAdminRemove();
    await confirmAdminRemove();
    await screen.findByRole('alert');
    expect(screen.getByRole('link', { name: 'Farid Haddad' })).toBeTruthy();
    expect(changePersonAction).toHaveBeenCalledOnce();
    await click(screen.getByRole('button', { name: 'Reload' }));
    await clickAdminRemove();
    await screen.findByRole('alertdialog');
    expect(changePersonAction).toHaveBeenCalledOnce();
    await confirmAdminRemove();
    expect(changePersonAction).toHaveBeenLastCalledWith(ADMIN_HOLDER.id, {
      kind: 'remove_role',
      role: 'admin',
      mode: 'reviewed',
      adminGrantReview: latest,
    });
  });

  it('shows a refusal next to the holder', async () => {
    vi.mocked(changePersonAction).mockResolvedValue({
      kind: 'refused',
      reason: 'last_it_admin',
      person: AUTHOR,
    });
    show('author', people(AUTHOR));
    await removeFarid();
    expect((await screen.findByRole('alert')).textContent).toContain('last active admin');
  });

  it('does not offer the admin role to someone who may do less', () => {
    show('admin', people(), LESSER);
    expect(screen.queryByRole('button', { name: 'Give this role' })).toBeNull();
    expect(screen.getByText(/This role allows more than your own roles do/)).toBeTruthy();
  });

  it('lists the auditors with Remove, and no way to give the role', () => {
    show('auditor', people(aPerson({ roles: [held('auditor')] })));
    expect(screen.getByRole('button', { name: /^Remove the Auditor role/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Give this role' })).toBeNull();
  });

  it.each([
    ['Next', '/admin/roles?role=author&after=c2'],
    ['First page', '/admin/roles?role=author'],
  ])('goes to the %s of the holders', async (name, href) => {
    show('author', { ...people(AUTHOR), next: 'c2' } as HoldersView, ADMIN, 'c1');
    await click(screen.getByRole('button', { name }));
    expect(router.push).toHaveBeenCalledWith(href, { scroll: false });
  });

  it('brings the top of the holders into view once the next page is shown', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { rerender } = show('author', { ...people(AUTHOR), next: 'c2' } as HoldersView);
    await click(screen.getByRole('button', { name: 'Next' }));
    const state: RolesState = { role: 'author', after: 'c2', unit: null };
    const view: RolesView = {
      state,
      counts: counts(),
      learners: { count: null, more: false },
      holders: people(SYNCED),
      unit: null,
      noUnits: false,
    };
    rerender(<RolesScreen view={view} viewer={ADMIN} />);
    expect(scrolled.mock.contexts).toEqual([screen.getByRole('region', { name: 'Role holders' })]);
  });

  it('says a page is past the end, and leads back, when its last holder went', () => {
    show('author', people(), ADMIN, 'c1');
    expect(screen.queryByText(/No one has the Creator role/)).toBeNull();
    expect(screen.getByText('This page is past the end of the list.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'First page' })).toBeTruthy();
  });

  it('says so when the person was removed meanwhile, and asks for the list again', async () => {
    vi.mocked(changePersonAction).mockResolvedValue({ kind: 'gone' });
    show('author', people(AUTHOR));
    await removeFarid();
    expect(await answered('status', /Farid Haddad no longer exists here/)).toBeTruthy();
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('giving a role', () => {
  const giveThis = () => screen.getByRole('button', { name: 'Give this role' });
  async function pick(person: Person): Promise<void> {
    if (giveThis().getAttribute('aria-expanded') === 'false') {
      await click(giveThis());
    }
    const query = (person.displayName ?? person.email).slice(0, 3).toLowerCase();
    vi.mocked(findPeopleAction).mockImplementation(matchFor(query, person));
    await click(screen.getByRole('button', { name: /^Give the Creator role/ }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Find a person' }), query);
    await click(await screen.findByRole('option', { name: /Tomas Berg|Farid Haddad/ }));
  }

  it('opens the search for a person when asked, with the focus on it, and closes it again', async () => {
    show('author', people(AUTHOR), ADMIN);
    expect(screen.queryByRole('button', { name: /^Give the Creator role/ })).toBeNull();
    await click(giveThis());
    const field = screen.getByRole('button', { name: /^Give the Creator role/ });
    expect(document.activeElement).toBe(field);
    const search = document.getElementById(giveThis().getAttribute('aria-controls') ?? '');
    expect(search?.contains(field)).toBe(true);
    await click(giveThis());
    expect(screen.queryByRole('button', { name: /^Give the Creator role/ })).toBeNull();
  });

  it('asks first, then gives the role and says so', async () => {
    vi.mocked(changePersonAction).mockResolvedValue({
      kind: 'done',
      person: { ...NEWCOMER, roles: [held('author')] },
    });
    show('author', people(AUTHOR), ADMIN);
    await pick(NEWCOMER);
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByText('Give Tomas Berg the Creator role?')).toBeTruthy();
    await click(dialog.getByRole('button', { name: 'Give role' }));
    expect(changePersonAction).toHaveBeenCalledWith(NEWCOMER.id, {
      kind: 'give_role',
      role: 'author',
    });
    expect((await answered('status', /now has/)).textContent).toBe(
      'Tomas Berg now has the Creator role.',
    );
    expect(giveThis().getAttribute('aria-expanded')).toBe('false');
  });

  it.each([
    ['alert', 'check_device'],
    ['status', 'asked'],
  ] as const)('answers as an %s when the one-time code is %s', async (role, state) => {
    vi.mocked(changePersonAction).mockResolvedValue({
      kind: 'done',
      person: { ...NEWCOMER, roles: [held('author')] },
      signInCode: { state, serverRole: 'lms-admin' },
    });
    show('author', people(AUTHOR), ADMIN);
    await pick(NEWCOMER);
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Give role' }));
    expect(await answered(role, /now has the Creator role.*one-time code/)).toBeTruthy();
  });

  it('lets the same person be tried again after a failure', async () => {
    vi.mocked(changePersonAction).mockResolvedValue({ kind: 'failed', requestId: null });
    show('author', people(AUTHOR), ADMIN);
    await pick(NEWCOMER);
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Give role' }));
    expect(await answered('alert', /./)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await pick(NEWCOMER);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });

  it('sends nothing when the question is cancelled', async () => {
    show('author', people(AUTHOR), ADMIN);
    await pick(NEWCOMER);
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(changePersonAction).not.toHaveBeenCalled();
  });

  it('says at once when the person already has the role', async () => {
    show('author', people(AUTHOR), ADMIN);
    await pick(AUTHOR);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This person already has this role.',
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  describe('after Remove, to someone who was picked while they still had the role', () => {
    const removed: Person = { ...AUTHOR, roles: [] };
    const FIELD = /^Give the Creator role/;

    it('no longer says they have it, and leaves the focus on what was done', async () => {
      vi.mocked(changePersonAction).mockResolvedValue({ kind: 'done', person: removed });
      show('author', people(AUTHOR), ADMIN);
      await pick(AUTHOR);
      await removeFarid();
      const said = await answered('status', /no longer has the Creator role/);
      expect(screen.queryByText('This person already has this role.')).toBeNull();
      expect(screen.getByRole('button', { name: FIELD }).textContent).not.toContain('Farid');
      expect(document.activeElement?.contains(said)).toBe(true);
    });

    it('lets them be picked again', async () => {
      vi.mocked(changePersonAction).mockResolvedValue({ kind: 'done', person: removed });
      show('author', people(AUTHOR), ADMIN);
      await pick(AUTHOR);
      await removeFarid();
      await answered('status', /no longer has/);
      await pick(removed);
      // The Remove question can still be animating out. Only the new question proves it worked.
      const name = 'Give Farid Haddad the Creator role?';
      expect(screen.getByRole('alertdialog', { name })).toBeTruthy();
    });

    it('clears each time, though the same sentence is said twice', async () => {
      vi.mocked(changePersonAction).mockResolvedValue({ kind: 'done', person: removed });
      show('author', people(AUTHOR), ADMIN);
      for (let time = 0; time < 2; time += 1) {
        await pick(AUTHOR);
        await screen.findByText('This person already has this role.');
        await removeFarid();
        await waitFor(() =>
          expect(screen.queryByText('This person already has this role.')).toBeNull(),
        );
      }
    });

    it('keeps the question open while the change is on its way, so its answer is not missed', async () => {
      let finish: (result: Awaited<ReturnType<typeof changePersonAction>>) => void = () =>
        undefined;
      vi.mocked(changePersonAction).mockReturnValue(new Promise((resolve) => (finish = resolve)));
      show('author', people(AUTHOR), ADMIN);
      await removeFarid();
      await userEvent.keyboard('{Escape}');
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      finish({ kind: 'done', person: removed });
      expect(await answered('status', /no longer has the Creator role/)).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });
  });

  it('reads that reason out with the field the person was picked in', async () => {
    show('author', people(AUTHOR), ADMIN);
    await pick(AUTHOR);
    await screen.findByRole('alert');
    const field = screen.queryByRole('button', {
      name: /^Give the Creator role/,
      description: (described) => described.includes('This person already has this role.'),
    });
    expect(field).not.toBeNull();
  });
});

describe('the role of a manager, before it is given', () => {
  const NOTE =
    'They will see everyone\u2019s progress. For one team only, use Managers over a unit below.';
  const note = (): HTMLElement | undefined =>
    screen.queryAllByText((_text, node) => node?.textContent === NOTE)[0];

  it('says what a manager over a unit sees less of', () => {
    show('manager', people());
    expect(screen.getByText('Sees how everyone is doing, or only their own teams.')).toBeTruthy();
  });

  it('says beside the button that everyone is seen, with a link to the units', async () => {
    show('manager', people());
    await click(screen.getByRole('button', { name: 'Give this role' }));
    expect(note()).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Managers over a unit' });
    expect(link.getAttribute('href')).toBe('#managers-over-a-unit');
  });

  it.each([
    ['another role', 'author', ADMIN],
    ['someone who cannot give it', 'manager', viewerWith('auditor')],
  ] as const)('says nothing of it for %s', async (_case, role, viewer) => {
    show(role, people(), viewer);
    const open = screen.queryByRole('button', { name: 'Give this role' });
    if (open) {
      await click(open);
    }
    expect(note()).toBeUndefined();
  });
});
