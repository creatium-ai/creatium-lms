import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aGroup, GROUP_ID, MEMBER_ID } from '../../../../../../../test/groups';
import { renderInTheme } from '../../../../../../../test/render';
import { GroupScreen, type GroupScreenProps } from '../GroupScreen';
import type { GroupView, MemberRow } from '../load';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
const actions = vi.hoisted(() => ({
  changeGroupAction: vi.fn(),
  deleteGroupAction: vi.fn(),
  addMembersAction: vi.fn(),
  removeMembersAction: vi.fn(),
}));
vi.mock('../../_actions/actions', () => actions);
const find = vi.fn();
const found = (body: object) => Promise.resolve(Response.json(body));

const LENA: MemberRow = {
  id: MEMBER_ID,
  name: 'Lena Okafor',
  email: 'lena.okafor@example.org',
  status: 'active',
  sources: ['manual'],
};
const TOMAS: MemberRow = {
  id: '11111111-1111-4111-8111-111111111112',
  name: 'Tomas Lind',
  email: 'tomas.lind@example.org',
  status: 'deactivated',
  sources: ['scim'],
};
const NOBODY = { kind: 'missing' } as const;
const view = (group = {}, members: MemberRow[] = [LENA, TOMAS], page = {}): GroupView => ({
  kind: 'group',
  group: aGroup(group),
  members: {
    kind: 'rows',
    state: { q: null, after: null, page: null, size: 50 },
    rows: members,
    next: null,
    recovered: false,
    ...page,
  },
});
const screenOf = (props: Partial<GroupScreenProps> = {}) => (
  <GroupScreen view={view()} canManage {...props} />
);
const show = (props: Partial<GroupScreenProps> = {}) => renderInTheme(screenOf(props));
const button = (name: string) => screen.getByRole('button', { name });
const list = () => within(screen.getByRole('list', { name: 'Members' }));
const click = (name: string) => userEvent.click(button(name));
const openPicker = async () => {
  await click('Add people');
  await userEvent.click(screen.getByRole('button', { name: /^Add a person/ }));
};
const refused = (reason: string) => ({ kind: 'refused', reason, requestId: null });
const confirm = async (name: string) =>
  userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name }));

const optionsOf = (name: string) => list().queryByRole('button', { name: `Options for ${name}` });
/** Removing is in the menu of the person's row. */
const askRemove = async (name: string): Promise<void> => {
  await click(`Options for ${name}`);
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from group' }));
};

beforeEach(() => {
  [...Object.values(router), ...Object.values(actions)].forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
  find.mockReset();
  vi.stubGlobal('fetch', find);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a group made by hand', () => {
  it('names the group and lists its people', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Field sales');
    expect(list().getByRole('link', { name: 'Lena Okafor' }).getAttribute('href')).toBe(
      `/admin/people/${MEMBER_ID}`,
    );
  });

  it('sends only what changed, says so and goes back to its button', async () => {
    actions.changeGroupAction.mockResolvedValue({ kind: 'saved', group: aGroup() });
    show();
    await click('Edit group');
    await userEvent.clear(screen.getByRole('textbox', { name: 'Description' }));
    await click('Save');
    expect(actions.changeGroupAction).toHaveBeenCalledWith(GROUP_ID, {
      description: null,
      was: { description: aGroup().description },
    });
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(document.activeElement).toBe(button('Edit group'));
  });

  it('sends nothing when nothing changed', async () => {
    show();
    await click('Edit group');
    await click('Save');
    expect(actions.changeGroupAction).not.toHaveBeenCalled();
    expect(button('Edit group')).toBeTruthy();
  });

  it('checks the name before sending, and goes to it', async () => {
    show();
    await click('Edit group');
    const name = screen.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(name);
    await userEvent.type(name, '   ');
    await click('Save');
    expect(
      screen.getByText('Give the group a name of up to 200 characters, with no hidden ones.'),
    ).toBeTruthy();
    expect(document.activeElement).toBe(name);
    expect(actions.changeGroupAction).not.toHaveBeenCalled();
  });

  it('puts a name clash on the name and keeps what was typed', async () => {
    actions.changeGroupAction.mockResolvedValue(refused('name_taken'));
    show();
    await click('Edit group');
    const name = screen.getByRole('textbox', { name: 'Name' });
    await userEvent.type(name, ' north');
    await click('Save');
    expect(await screen.findByText(/Another group already has this name/)).toBeTruthy();
    expect((name as HTMLInputElement).value).toBe('Field sales north');
  });

  it('says so when no answer came back', async () => {
    actions.changeGroupAction.mockRejectedValue(new Error('gone'));
    show();
    await click('Edit group');
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' 2');
    await click('Save');
    expect(await screen.findByText(/we do not know whether this was saved/)).toBeTruthy();
  });

  it('sends the old name that is put back after a save without an answer', async () => {
    actions.changeGroupAction.mockResolvedValueOnce(refused('unreachable'));
    actions.changeGroupAction.mockResolvedValueOnce({ kind: 'saved', group: aGroup() });
    show();
    await click('Edit group');
    const name = screen.getByRole('textbox', { name: 'Name' });
    await userEvent.type(name, ' 2');
    await click('Save');
    await screen.findByText(/we do not know whether this was saved/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Field sales');
    await click('Save');
    expect(actions.changeGroupAction).toHaveBeenLastCalledWith(GROUP_ID, {
      name: 'Field sales',
      was: { name: 'Field sales' },
    });
    expect(await screen.findByText('Saved.')).toBeTruthy();
  });
});

describe('what a row says of a person', () => {
  /** What stands in the one row after the name and the email. */
  const said = (member: Partial<MemberRow>, group = {}): string => {
    show({ view: view(group, [{ ...LENA, ...member }]) });
    return list().getByRole('listitem').textContent?.split(LENA.email)[1] ?? '';
  };

  it.each([
    ['nothing of who is active and was added like the others', {}, {}, ''],
    ['who has yet to sign in', { status: 'invited' as const }, {}, 'Not signed in yet'],
    ['who is deactivated', { status: 'deactivated' as const }, {}, 'Deactivated'],
    ['who a sync put in a group made by hand', { sources: ['scim'] }, {}, 'From the sync'],
    ['who a sync holds too', { sources: ['manual', 'scim'] }, {}, 'From the sync'],
    [
      'nothing of the people a sync put in its own group',
      { sources: ['scim'] },
      { source: 'scim' },
      '',
    ],
    ['who was added by hand to the group of a sync', {}, { source: 'scim' }, 'Added by hand'],
  ])('%s', (_what, member, group, expected) => {
    expect(said(member, group)).toBe(expected);
  });
});

describe('removing a person', () => {
  it('is offered only for someone added by hand', () => {
    show();
    expect(optionsOf('Lena Okafor')).not.toBeNull();
    expect(optionsOf('Tomas Lind')).toBeNull();
  });

  it('keeps focus in the list once the person and their button are gone', async () => {
    actions.removeMembersAction.mockResolvedValue({
      kind: 'removed',
      outcome: { removed: [MEMBER_ID], stillMembers: [], notMembers: [] },
    });
    const { rerender } = show();
    await askRemove('Lena Okafor');
    await confirm('Remove');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    rerender(screenOf({ view: view({}, [TOMAS]) }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Members list' })),
    );
  });

  it('keeps focus in the list also when the person goes before the question does', async () => {
    let answer: (result: object) => void = () => undefined;
    actions.removeMembersAction.mockReturnValue(new Promise((done) => (answer = done)));
    const { rerender } = show();
    await askRemove('Lena Okafor');
    await confirm('Remove');
    rerender(screenOf({ view: view({}, [TOMAS]) }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    const outcome = { removed: [MEMBER_ID], stillMembers: [], notMembers: [] };
    answer({ kind: 'removed', outcome });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Members list' }));
  });

  it('asks first, then says what became of them', async () => {
    actions.removeMembersAction.mockResolvedValue({
      kind: 'removed',
      outcome: { removed: [MEMBER_ID], stillMembers: [], notMembers: [] },
    });
    show();
    await askRemove('Lena Okafor');
    expect(actions.removeMembersAction).not.toHaveBeenCalled();
    await confirm('Remove');
    expect(actions.removeMembersAction).toHaveBeenCalledWith(GROUP_ID, [MEMBER_ID]);
    expect(await screen.findByText('Lena Okafor was removed from this group.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it.each([
    ['the viewer can only read', { canManage: false }],
    ['only the sync keeps the member', { view: view({}, [{ ...LENA, sources: ['scim'] }, TOMAS]) }],
    ['the member is gone', { view: view({}, [TOMAS]) }],
    ['another person with that name is shown', { view: view({}, [{ ...LENA, id: TOMAS.id }]) }],
  ] as const)(
    'closes an unsent confirmation when the refreshed page changes: %s',
    async (_, refreshed) => {
      const { rerender } = show();
      await askRemove('Lena Okafor');
      await screen.findByRole('alertdialog', { name: 'Remove Lena Okafor from this group?' });
      rerender(screenOf(refreshed));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Members list' }));
      rerender(screenOf());
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(actions.removeMembersAction).not.toHaveBeenCalled();
    },
  );

  it('still removes a manual hold when a refresh also shows a directory hold', async () => {
    actions.removeMembersAction.mockResolvedValue({
      kind: 'removed',
      outcome: {
        removed: [],
        stillMembers: [{ personId: MEMBER_ID, sources: ['scim'] }],
        notMembers: [],
      },
    });
    const { rerender } = show();
    await askRemove('Lena Okafor');
    rerender(
      screenOf({ view: view({ source: 'scim' }, [{ ...LENA, sources: ['manual', 'scim'] }]) }),
    );
    await confirm('Remove');
    expect(actions.removeMembersAction).toHaveBeenCalledExactlyOnceWith(GROUP_ID, [MEMBER_ID]);
    expect(await screen.findByText(/a sync still keeps them in this group/)).toBeTruthy();
  });

  it('does not carry a removal confirmation into another group with the same member', async () => {
    const { rerender } = show();
    await askRemove('Lena Okafor');
    rerender(screenOf({ view: view({ id: '22222222-2222-4222-8222-222222222299' }) }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(actions.removeMembersAction).not.toHaveBeenCalled();
  });

  it('says a sync still keeps them', async () => {
    actions.removeMembersAction.mockResolvedValue({
      kind: 'removed',
      outcome: {
        removed: [],
        stillMembers: [{ personId: MEMBER_ID, sources: ['scim'] }],
        notMembers: [],
      },
    });
    show();
    await askRemove('Lena Okafor');
    await confirm('Remove');
    expect(await screen.findByText(/a sync still keeps them in this group/)).toBeTruthy();
  });
});

describe('adding a person', () => {
  const pick = async (): Promise<void> => {
    await openPicker();
    await userEvent.click(await screen.findByRole('option', { name: /Asha Rao/ }));
  };
  const ASHA = { id: LENA.id, name: 'Asha Rao', email: 'asha.rao@example.org', status: 'active' };
  const inactive = { ...ASHA, status: 'deactivated' };
  const other = { id: TOMAS.id, name: 'Eli Park', email: 'eli@example.org', status: 'active' };
  const reopen = () => userEvent.click(screen.getByRole('button', { name: /^Add a person/ }));

  it('clears a deactivated choice on reopening and lets another person be added', async () => {
    find
      .mockImplementationOnce(() => found({ kind: 'found', people: [ASHA], next: null }))
      .mockImplementation(() => found({ kind: 'found', people: [inactive, other], next: null }));
    actions.addMembersAction.mockResolvedValue({ kind: 'added', outcome: { added: [other.id] } });
    show();
    await pick();
    await reopen();
    const option = await screen.findByRole('option', { name: /Asha Rao/ });
    expect(option.getAttribute('aria-disabled')).toBe('true');
    await userEvent.keyboard('{Escape}');
    const reason = 'Asha Rao is deactivated, so they cannot be added.';
    expect(screen.getByText(reason)).toBeTruthy();
    await click('Add to group');
    expect(actions.addMembersAction).not.toHaveBeenCalled();
    expect(screen.getByText(reason)).toBeTruthy();
    await reopen();
    await userEvent.click(await screen.findByRole('option', { name: /Eli Park/ }));
    expect(screen.queryByText(reason)).toBeNull();
    await click('Add to group');
    expect(actions.addMembersAction).toHaveBeenCalledExactlyOnceWith(GROUP_ID, [other.id]);
  });

  it('keeps an off-page choice and locks the picker during the add', async () => {
    const reply = Promise.withResolvers<unknown>();
    find
      .mockImplementationOnce(() => found({ kind: 'found', people: [ASHA], next: null }))
      .mockImplementation(() =>
        found({ kind: 'found', people: [{ ...other, status: 'deactivated' }], next: null }),
      );
    actions.addMembersAction.mockReturnValueOnce(reply.promise);
    show();
    await pick();
    await reopen();
    await screen.findByRole('option', { name: /Eli Park/ });
    await userEvent.keyboard('{Escape}');
    await click('Add to group');
    expect(actions.addMembersAction).toHaveBeenCalledExactlyOnceWith(GROUP_ID, [ASHA.id]);
    const picker = screen.getByRole<HTMLButtonElement>('button', { name: /^Add a person/ });
    expect(picker.disabled).toBe(true);
    await act(async () => reply.resolve({ kind: 'added', outcome: { added: [ASHA.id] } }));
    expect(screen.getByText('Asha Rao was added.')).toBeTruthy();
    expect(picker.disabled).toBe(false);
  });

  it('ignores a canceled search for the same choice and keeps the newer page cursor', async () => {
    const old = Promise.withResolvers<Response>();
    find
      .mockImplementationOnce(() => found({ kind: 'found', people: [ASHA], next: null }))
      .mockReturnValueOnce(old.promise)
      .mockImplementationOnce(() => found({ kind: 'found', people: [other], next: 'new' }))
      .mockImplementation(() => found({ kind: 'found', people: [ASHA], next: null }));
    actions.addMembersAction.mockResolvedValue({ kind: 'added', outcome: { added: [ASHA.id] } });
    show();
    await pick();
    await reopen();
    await waitFor(() => expect(find).toHaveBeenCalledTimes(2));
    await userEvent.keyboard('{Escape}');
    await reopen();
    await screen.findByRole('option', { name: /Eli Park/ });
    await act(async () =>
      old.resolve(Response.json({ kind: 'found', people: [inactive], next: 'old' })),
    );
    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Result pages' })).getByRole('button', {
        name: /Next/,
      }),
    );
    await screen.findByRole('option', { name: /Asha Rao/ });
    expect(find).toHaveBeenLastCalledWith(expect.stringContaining('after=new'), expect.anything());
    await userEvent.keyboard('{Escape}');
    await click('Add to group');
    expect(actions.addMembersAction).toHaveBeenCalledExactlyOnceWith(GROUP_ID, [ASHA.id]);
  });

  it('does not call someone added who is only waiting to sign in', async () => {
    const people = [{ ...ASHA, status: 'invited' }];
    find.mockImplementation(() => found({ kind: 'found', people, next: null }));
    show();
    await openPicker();
    const option = await screen.findByRole('option', { name: /Asha Rao/ });
    expect(option.textContent).toContain('asha.rao@example.org · Not signed in yet');
  });

  it('asks for a person before anything is sent', async () => {
    show();
    await click('Add people');
    await click('Add to group');
    expect(screen.getByText('Choose a person to add.')).toBeTruthy();
    expect(actions.addMembersAction).not.toHaveBeenCalled();
  });

  it.each([
    [{ added: [ASHA.id], alreadyMembers: [], notAdded: [] }, 'Asha Rao was added.'],
    [{ added: [], alreadyMembers: [ASHA.id], notAdded: [] }, 'Asha Rao was already in this group.'],
    [
      { added: [], alreadyMembers: [], notAdded: [{ personId: ASHA.id, reason: 'deactivated' }] },
      'Asha Rao is deactivated, so they cannot be added.',
    ],
  ])('says what became of them', async (outcome, text) => {
    find.mockImplementation(() => found({ kind: 'found', people: [ASHA], next: null }));
    actions.addMembersAction.mockResolvedValue({ kind: 'added', outcome });
    show();
    await pick();
    await click('Add to group');
    expect(actions.addMembersAction).toHaveBeenCalledWith(GROUP_ID, [ASHA.id]);
    expect(await screen.findByText(text)).toBeTruthy();
  });
});

describe('when the people to add cannot be listed', () => {
  it.each([
    [() => found({ kind: 'problem', reason: 'too_long' }), 'Keep the search to 100 characters.'],
    [() => Promise.reject(new TypeError('offline')), /could not reach the server, so the people/],
    [() => Promise.resolve(new Response('', { status: 500 })), /could not be listed. Try again/],
  ])('says so without talking about saving', async (answer, text) => {
    find.mockImplementation(answer);
    show();
    await openPicker();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText(/saved/)).toBeNull();
  });
});

describe('a change overtaken by someone else', () => {
  const expectReasonHasFocus = async (text: string): Promise<void> => {
    const reason = screen.getByRole('alert');
    expect(reason.textContent).toContain(text);
    await waitFor(() => expect(document.activeElement).toBe(reason.closest('[tabindex]')));
  };

  it('sends only what this form changed after another admin renamed the group', async () => {
    actions.changeGroupAction.mockResolvedValue({ kind: 'saved', group: aGroup() });
    const { rerender } = show();
    await click('Edit group');
    rerender(screenOf({ view: view({ name: 'Road sales' }) }));
    const description = screen.getByRole('textbox', { name: 'Description' });
    await userEvent.clear(description);
    await userEvent.type(description, 'New words');
    await click('Save');
    expect(actions.changeGroupAction).toHaveBeenCalledWith(GROUP_ID, {
      description: 'New words',
      was: { description: aGroup().description },
    });
  });

  it('keeps the reason and focus when a sync takes the group and the form goes', async () => {
    actions.changeGroupAction.mockResolvedValue(refused('synced'));
    const { rerender } = show();
    await click('Edit group');
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' 2');
    await click('Save');
    await screen.findByRole('alert');
    rerender(screenOf({ view: view({ source: 'scim' }) }));
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    await expectReasonHasFocus('A sync keeps this group now');
  });

  it('keeps the reason and focus when the Delete button goes', async () => {
    actions.deleteGroupAction.mockResolvedValue(refused('not_allowed'));
    const { rerender } = show();
    await click('Delete group');
    await confirm('Delete group');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    rerender(screenOf({ canManage: false }));
    expect(screen.queryByRole('button', { name: 'Delete group' })).toBeNull();
    await expectReasonHasFocus('You are not allowed to change groups');
  });
});

describe('deleting', () => {
  it('does not say another group was deleted while the first delete is pending', async () => {
    const reply = Promise.withResolvers<{ kind: 'deleted' }>();
    actions.deleteGroupAction.mockReturnValueOnce(reply.promise);
    const { rerender } = show();
    await click('Delete group');
    await confirm('Delete group');
    expect(actions.deleteGroupAction).toHaveBeenCalledTimes(1);
    rerender(screenOf({ view: view({ id: '22222222-2222-4222-8222-222222222299' }) }));
    rerender(screenOf({ view: NOBODY }));
    expect(screen.getByRole('heading', { name: 'This group no longer exists' })).toBeTruthy();
    await act(async () => reply.resolve({ kind: 'deleted' }));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('says how many people are in it, then goes to the list', async () => {
    actions.deleteGroupAction.mockResolvedValue({ kind: 'deleted' });
    show();
    await click('Delete group');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('2 people are in it. They stay in your organization.');
    await confirm('Delete group');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/people/groups?deleted=1'));
  });

  it.each([
    ['synced', /A sync keeps this group now/],
    ['in_use', /Courses are assigned to this group.*under "Assigned to"/],
  ])('says why it was refused: %s', async (reason, text) => {
    actions.deleteGroupAction.mockResolvedValue(refused(reason));
    show();
    await click('Delete group');
    await confirm('Delete group');
    expect(await screen.findByText(text)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('a group a sync keeps, and a viewer who may only read', () => {
  it('says the sync keeps it and offers no edit, add or delete', () => {
    show({ view: view({ source: 'scim' }) });
    expect(screen.getByText(/Your identity provider keeps this group up to date/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit group' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add people' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete group' })).toBeNull();
    expect(optionsOf('Lena Okafor')).not.toBeNull();
  });

  it.each([
    ['manual', true],
    ['scim', false],
  ])('says what removing does to courses, for a %s group', async (source, canAddBack) => {
    show({ view: view({ source }) });
    await askRemove('Lena Okafor');
    const text = (await screen.findByRole('alertdialog')).textContent ?? '';
    expect(text).toContain('courses they have only through it are taken away');
    expect(text.includes('add them again')).toBe(canAddBack);
  });

  it('offers a reader nothing to change, and says why', () => {
    show({ canManage: false });
    expect(screen.getByText(/You can see groups but not change them/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit group' })).toBeNull();
    expect(list().queryByRole('button')).toBeNull();
  });
});

describe('when there is no group to show', () => {
  it('tells an address nobody has from a group that went while it was open', () => {
    const { rerender } = show();
    rerender(screenOf({ view: NOBODY }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'This group no longer exists',
    );
    cleanup();
    show({ view: NOBODY });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('This group does not exist');
  });

  it('invites adding the first person, and keeps the group when its people fail to load', () => {
    show({ view: view({ memberCount: 0 }, []) });
    expect(screen.getByText('Nobody is in this group yet')).toBeTruthy();
    cleanup();
    const members = {
      kind: 'problem',
      state: { q: 'len', after: null, page: null, size: 50 },
      problem: { kind: 'unavailable', reason: 'network' },
    } as const;
    show({ view: { kind: 'group', group: aGroup(), members } });
    expect(
      within(screen.getByRole('alert')).getByText(/The members could not be loaded/),
    ).toBeTruthy();
    const search = screen.getByRole('searchbox', { name: 'Search members by name or email' });
    expect((search as HTMLInputElement).value).toBe('len');
    expect(button('Edit group')).toBeTruthy();
  });
});

describe('the pages of its people', () => {
  const pages = () => screen.getByRole('navigation', { name: 'Pages of members' });

  it('say which people these are, of how many, and lead on', async () => {
    show({ view: view({}, [LENA, TOMAS], { next: 'c2', total: 120 }) });
    expect(pages().textContent).toContain('of 120');
    expect(pages().textContent).toContain('Page 1 of 3');
    await click('Next page');
    const next = `/admin/people/groups/${GROUP_ID}?after=c2&page=2`;
    expect(router.push).toHaveBeenCalledWith(next, { scroll: false });
  });

  it('work when the people were not counted', async () => {
    show({ view: view({}, [LENA, TOMAS], { next: 'c2' }) });
    expect(pages().textContent).toMatch(/Showing 1\u20132(?! of)/);
    await click('Next page');
    expect(router.push).toHaveBeenCalled();
  });
});

describe('giving the group a course', () => {
  it('is offered to someone who may assign courses, also where the members cannot be changed', () => {
    show({ view: view({ source: 'scim' }), canGiveCourse: true });
    expect(button('Give a course')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add people' })).toBeNull();
  });

  it('is not offered to anyone else', () => {
    show();
    expect(screen.queryByRole('button', { name: 'Give a course' })).toBeNull();
  });
});
