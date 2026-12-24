import type { OrgUnitMember } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { aMember, aUnit } from '../../../../../../test/org-units';
import { row, show, type Shown } from '../../../../../../test/org-screen';
import { aPerson } from '../../../../../../test/people';
import { findPeopleAction } from '../../../people/_pick/actions';
import { changeMemberAction } from '../../_actions/actions';
import type { MemberResult } from '../../_actions/member';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({
  changeUnitAction: vi.fn(),
  changeMemberAction: vi.fn(),
}));
vi.mock('../../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));

const SOUTH = aUnit({ name: 'South', memberCount: 2 });
const placed = (source: string) => ({
  orgUnitId: SOUTH.id,
  source,
  addedAt: '2026-11-03T09:00:00.000Z',
});
const ADA = aMember({ displayName: 'Ada Okoro', email: 'ada@example.org' });
const BO = aMember({ displayName: 'Bo Lindqvist', email: 'bo@example.org' });
const member = (person: OrgUnitMember, ...sources: string[]): OrgUnitMember => ({
  ...person,
  memberships: sources.map(placed),
});
const TOMAS = aPerson({ displayName: 'Tomas Berg', email: 'tomas.berg@example.org' });

const answer = (result: MemberResult) => vi.mocked(changeMemberAction).mockResolvedValue(result);
const open = (members: OrgUnitMember[], managesPeople = true): Shown =>
  show([SOUTH], { unit: SOUTH, members, managesPeople });
const people = () => screen.getByRole('list', { name: 'People in this team' });
const names = () =>
  within(people())
    .getAllByRole('listitem')
    .map((item) => item.querySelector('a')?.textContent);
const optionsOf = (name: string) => screen.getByRole('button', { name: `Options for ${name}` });
/** Removing is in the menu of the person's row. */
async function askRemove(user: Shown['user'], name: string): Promise<void> {
  await user.click(optionsOf(name));
  await user.click(await screen.findByRole('menuitem', { name: 'Remove from team' }));
}
const dialog = () => within(screen.getByRole('dialog'));
const picker = () => dialog().getByRole('button', { name: /^Person/ });
const add = () => dialog().getByRole('button', { name: 'Add to team' });
const confirm = () => within(screen.getByRole('alertdialog'));
const membersAsked = ({ api }: Shown) =>
  api.asked.filter((query) => query.get('view') === 'members').length;

async function pick({ user }: Shown): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Add people' }));
  await user.click(picker());
  await user.type(screen.getByRole('combobox', { name: 'Find a person' }), 'tom');
  await user.click(await screen.findByRole('option', { name: /Tomas Berg/ }));
}

beforeEach(() => {
  resetNavigation('/admin/organisation');
  vi.mocked(changeMemberAction).mockReset();
  vi.mocked(findPeopleAction).mockReset();
  vi.mocked(findPeopleAction).mockResolvedValue({ kind: 'found', items: [TOMAS], next: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('says who has yet to sign in, and nothing of the others', () => {
  open([member({ ...ADA, status: 'invited' }, 'manual'), member(BO, 'manual')]);
  const [ada, bo] = within(people()).getAllByRole('listitem');
  expect(ada?.textContent).toContain('Not signed in yet');
  expect(bo?.textContent).not.toContain('signed in');
});

describe('adding people to a unit', () => {
  it('asks first, then places the person who was picked', async () => {
    answer({ kind: 'added', unit: null });
    const shown = open([member(ADA, 'manual')]);
    await pick(shown);
    expect(changeMemberAction).not.toHaveBeenCalled();
    expect(dialog().getByText('Add people to South')).toBeTruthy();
    await shown.user.click(add());
    expect(changeMemberAction).toHaveBeenCalledWith(SOUTH.id, TOMAS.id, 'add');
    expect((await screen.findByText('Tomas Berg is now in this team.')).closest('[role]')).toBe(
      screen.getByText('Tomas Berg is now in this team.').closest('[role="status"]'),
    );
  });

  it('reads the list again, so the person is in it', async () => {
    answer({ kind: 'added', unit: null });
    const shown = open([member(ADA, 'manual')]);
    await pick(shown);
    shown.api.members.push(member(aMember({ displayName: 'Tomas Berg' }), 'manual'));
    await shown.user.click(add());
    await waitFor(() => expect(names()).toEqual(['Ada Okoro', 'Tomas Berg']));
  });

  it('shows the new count in the tree at once', async () => {
    answer({ kind: 'added', unit: { ...SOUTH, memberCount: 3 } });
    const shown = open([member(ADA, 'manual')]);
    await pick(shown);
    await shown.user.click(add());
    await waitFor(() => expect(row('South').textContent).toContain('3 people'));
  });

  it('does not offer to add a deactivated person', async () => {
    const gone = { ...TOMAS, status: 'deactivated' as const };
    vi.mocked(findPeopleAction).mockResolvedValue({ kind: 'found', items: [gone], next: null });
    await pick(open([]));
    expect((await screen.findByRole('alert')).textContent).toMatch(/deactivated/);
    expect(add()).toHaveProperty('disabled', true);
  });

  it('says why when the person was not placed', async () => {
    answer({ kind: 'not_placed' });
    const shown = open([]);
    await pick(shown);
    await shown.user.click(add());
    expect((await screen.findByRole('alert')).textContent).toContain('Tomas Berg was not added.');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it.each([
    ['was not placed', () => answer({ kind: 'not_placed' })],
    [
      'could not be sent',
      () => vi.mocked(changeMemberAction).mockRejectedValue(new TypeError('no connection')),
    ],
  ])('keeps the person who %s, to try again without a new search', async (_, fail) => {
    fail();
    const shown = open([]);
    await pick(shown);
    await shown.user.click(add());
    await screen.findByRole('alert');
    expect(picker().textContent).toContain('Tomas Berg');
    answer({ kind: 'added', unit: null });
    await shown.user.click(add());
    expect(await screen.findByText('Tomas Berg is now in this team.')).toBeTruthy();
    expect(changeMemberAction).toHaveBeenCalledTimes(2);
    expect(changeMemberAction).toHaveBeenLastCalledWith(SOUTH.id, TOMAS.id, 'add');
    expect(screen.queryByRole('dialog')).toBeNull();
    const main = screen.getByRole('button', { name: 'Add people' });
    await waitFor(() => expect(document.activeElement).toBe(main));
  });

  it('offers to read the list again when no clear answer came', async () => {
    answer({ kind: 'unreachable' });
    const shown = open([]);
    await pick(shown);
    await shown.user.click(add());
    const alert = within(await screen.findByRole('alert'));
    const before = membersAsked(shown);
    await shown.user.click(alert.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(membersAsked(shown)).toBe(before + 1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when the change could not be sent', async () => {
    vi.mocked(changeMemberAction).mockRejectedValue(new TypeError('no connection'));
    const shown = open([]);
    await pick(shown);
    await shown.user.click(add());
    expect((await screen.findByRole('alert')).textContent).toContain('could not be sent');
  });
});

describe('removing a person from a unit', () => {
  it('is offered only for a person someone placed here by hand', () => {
    open([member(ADA, 'manual', 'scim'), member(BO, 'scim')]);
    expect(optionsOf('Ada Okoro')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Bo Lindqvist/ })).toBeNull();
  });

  it('is not offered for a place in a unit below', () => {
    open([aMember({ displayName: 'Cy Varga' })]);
    expect(screen.queryByRole('button', { name: /Cy Varga/ })).toBeNull();
  });

  it('asks first, saying what it does, and sends nothing on Cancel', async () => {
    const { user } = open([member(ADA, 'manual')]);
    await askRemove(user, 'Ada Okoro');
    expect(confirm().getByText('Remove Ada Okoro from South?')).toBeTruthy();
    expect(confirm().getByText(/they will be in none until someone adds them to one/)).toBeTruthy();
    await user.click(confirm().getByRole('button', { name: 'Cancel' }));
    expect(changeMemberAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(optionsOf('Ada Okoro')));
  });

  it('says in the question when a sync also keeps the person here', async () => {
    const { user } = open([member(ADA, 'manual', 'scim')]);
    await askRemove(user, 'Ada Okoro');
    expect(confirm().getByText(/Your identity provider also keeps them/)).toBeTruthy();
  });

  it('removes them, reads the list again and says so', async () => {
    answer({ kind: 'removed', still: [], unit: { ...SOUTH, memberCount: 1 } });
    const shown = open([member(ADA, 'manual'), member(BO, 'manual')]);
    await askRemove(shown.user, 'Ada Okoro');
    shown.api.members.shift();
    await shown.user.click(confirm().getByRole('button', { name: 'Remove from team' }));
    expect(changeMemberAction).toHaveBeenCalledWith(SOUTH.id, ADA.id, 'remove');
    await waitFor(() => expect(names()).toEqual(['Bo Lindqvist']));
    expect(screen.getByText('Ada Okoro was removed from this team.')).toBeTruthy();
    expect(row('South').textContent).toContain('1 person');
  });

  it('moves focus to the list once the row and its button are gone', async () => {
    answer({ kind: 'removed', still: [], unit: null });
    const shown = open([member(ADA, 'manual'), member(BO, 'manual')]);
    await askRemove(shown.user, 'Ada Okoro');
    shown.api.members.shift();
    await shown.user.click(confirm().getByRole('button', { name: 'Remove from team' }));
    await waitFor(() => expect(names()).toEqual(['Bo Lindqvist']));
    await waitFor(() => expect(document.activeElement).toBe(people()));
  });

  it('moves focus to the list too when the person turns out to be gone already', async () => {
    answer({ kind: 'gone' });
    const shown = open([member(ADA, 'manual'), member(BO, 'manual')]);
    await askRemove(shown.user, 'Ada Okoro');
    shown.api.members.shift();
    await shown.user.click(confirm().getByRole('button', { name: 'Remove from team' }));
    await waitFor(() => expect(names()).toEqual(['Bo Lindqvist']));
    await waitFor(() => expect(document.activeElement).toBe(people()));
    expect(screen.getByRole('alert').textContent).toContain('Nothing was changed');
  });

  it('sends nothing more for a second press while the first is on its way', async () => {
    let finish: (result: MemberResult) => void = () => undefined;
    vi.mocked(changeMemberAction).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user } = open([member(ADA, 'manual'), member(BO, 'manual')]);
    await askRemove(user, 'Ada Okoro');
    const sendIt = confirm().getByRole('button', { name: 'Remove from team' });
    // Both presses land before the page is drawn again with the button switched off.
    sendIt.click();
    sendIt.click();
    await waitFor(() => expect(changeMemberAction).toHaveBeenCalledTimes(1));
    finish({ kind: 'by_source' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(changeMemberAction).toHaveBeenCalledTimes(1);
  });

  it('says so when a sync placed them and nothing was removed', async () => {
    answer({ kind: 'by_source' });
    const { user } = open([member(ADA, 'manual')]);
    await askRemove(user, 'Ada Okoro');
    await user.click(confirm().getByRole('button', { name: 'Remove from team' }));
    expect((await screen.findByRole('alert')).textContent).toContain('A sync placed Ada Okoro');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});

it('offers no way to add or remove people to someone who may only read', () => {
  open([member(ADA, 'manual')], false);
  expect(screen.queryByRole('button', { name: /^Add people/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Options for/ })).toBeNull();
  expect(names()).toEqual(['Ada Okoro']);
});
