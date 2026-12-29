import type { OrgUnit } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { aChild, aHolder, aUnit } from '../../../../../../test/org-units';
import { MAYBE_YOURS } from '../../../../../_ui/lost-answer';
import { changeUnitAction } from '../../_actions/actions';
import type { UnitChangeResult } from '../../_actions/change';
import { names, row, show } from '../../../../../../test/org-screen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ changeUnitAction: vi.fn() }));

const NORTH = aUnit({ name: 'North', childCount: 2 });
const SOUTH = aUnit({ name: 'South' });
const HARBOUR = aChild(NORTH, { name: 'Harbour', kind: 'division', childCount: 1 });
const MILL = aChild(NORTH, { name: 'Mill' });
const DOCK = aChild(HARBOUR, { name: 'Dock' });
const UNITS = [NORTH, SOUTH, HARBOUR, MILL, DOCK];
const NOTHING = {
  units: 0,
  people: 0,
  roles: false,
  rules: false,
  paths: false,
  mappings: false,
  other: false,
};

const answer = (result: UnitChangeResult) => vi.mocked(changeUnitAction).mockResolvedValue(result);
const refuse = (reason: 'name_taken' | 'inside_itself') =>
  answer({ kind: 'refused', refusal: { reason } });
const button = (name: string) => screen.getByRole('button', { name });
const more = () => screen.getByRole('button', { name: /^More for/ });
/** Adding a team inside, Rename, Move and Delete are in the team's menu. */
const choose = async (user: ReturnType<typeof show>['user'], name: string): Promise<void> => {
  await user.click(more());
  await user.click(await screen.findByRole('menuitem', { name }));
};
const place = (name: RegExp) => screen.findByRole('radio', { name });

const isOff = (radio: HTMLElement): boolean => radio.getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  resetNavigation('/admin/organisation');
  vi.mocked(changeUnitAction).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('renaming a unit', () => {
  const rename = async (name: string) => {
    const { user } = show(UNITS, { unit: SOUTH });
    await choose(user, 'Rename');
    const field = screen.getByRole('textbox', { name: 'Name' });
    await user.clear(field);
    if (name !== '') {
      await user.type(field, name);
    }
    await user.click(button('Save name'));
    return user;
  };

  it('sends the new name and shows it in the tree', async () => {
    answer({ kind: 'done', unit: { ...SOUTH, name: 'South coast' } });
    await rename('South coast');
    expect(changeUnitAction).toHaveBeenCalledWith({
      kind: 'rename',
      id: SOUTH.id,
      name: 'South coast',
      was: 'South',
    });
    await waitFor(() => expect(names()).toEqual(['North', 'South coast']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves it to where its new name belongs in the tree, at once', async () => {
    answer({ kind: 'done', unit: { ...SOUTH, name: 'anchor' } });
    await rename('anchor');
    await waitFor(() => expect(names()).toEqual(['anchor', 'North']));
  });

  it('keeps the dialog and what was typed when the name is taken', async () => {
    refuse('name_taken');
    await rename('North');
    expect((await screen.findByRole('alert')).textContent).toContain('already has this name');
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe('North');
    expect(names()).toEqual(['North', 'South']);
  });

  it('drops the refusal as soon as the name is edited, until the next one', async () => {
    refuse('name_taken');
    const user = await rename('North');
    await screen.findByRole('alert');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'e');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(button('Save name'));
    expect((await screen.findByRole('alert')).textContent).toContain('already has this name');
  });

  it('drops the error at the field as soon as the name is edited', async () => {
    const user = await rename('');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'S');
    expect(screen.queryByText('Give the team a name.')).toBeNull();
  });

  it('drops the warning of a change with no answer as soon as the name is edited', async () => {
    vi.mocked(changeUnitAction).mockRejectedValue(new TypeError('no connection'));
    const user = await rename('South coast');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'may or may not have been saved',
    );
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 's');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('asks for a name before sending anything', async () => {
    await rename('');
    expect(screen.getByText('Give the team a name.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }));
    expect(changeUnitAction).not.toHaveBeenCalled();
  });

  it('keeps the name as it was sent until the answer is in, so a refusal is about what is shown', async () => {
    const held = Promise.withResolvers<UnitChangeResult>();
    vi.mocked(changeUnitAction).mockReturnValue(held.promise);
    const user = await rename('North');
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    await user.type(field, 'e');
    expect(field.value).toBe('North');
    held.resolve({ kind: 'refused', refusal: { reason: 'name_taken' } });
    await screen.findByRole('alert');
    await user.type(field, 'e');
    expect(field.value).toBe('Northe');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closes, and says so, when the unit is gone', async () => {
    answer({ kind: 'gone' });
    await rename('South coast');
    await waitFor(() => expect(names()).toEqual(['North']));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/no longer exists/).closest('[role="status"]')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(row('North')));
  });

  it('says the change may have been saved when no answer comes back', async () => {
    vi.mocked(changeUnitAction).mockRejectedValue(new TypeError('no connection'));
    await rename('South coast');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'may or may not have been saved',
    );
  });
});

describe('moving a unit', () => {
  const openMove = async (unit: OrgUnit) => {
    const { user } = show(UNITS, { unit });
    await waitFor(() => expect(names()).toContain(unit.name));
    await choose(user, 'Move');
    return user;
  };

  it('moves it under the chosen unit, and shows it there', async () => {
    answer({
      kind: 'done',
      unit: { ...MILL, parentId: SOUTH.id, path: [{ id: SOUTH.id, name: 'South' }] },
    });
    const user = await openMove(MILL);
    await user.click(await place(/South/));
    await user.click(button('Move team'));
    expect(changeUnitAction).toHaveBeenCalledWith({
      kind: 'move',
      id: MILL.id,
      parentId: SOUTH.id,
      was: MILL.parentId,
    });
    await waitFor(() => expect(names()).toEqual(['North', 'Harbour', 'South', 'Mill']));
  });

  it('moves it to the top', async () => {
    answer({ kind: 'done', unit: { ...MILL, parentId: null, path: [] } });
    const user = await openMove(MILL);
    await user.click(await place(/At the top/));
    await user.click(button('Move team'));
    expect(changeUnitAction).toHaveBeenCalledWith({
      kind: 'move',
      id: MILL.id,
      parentId: null,
      was: MILL.parentId,
    });
    await waitFor(() => expect(row('Mill').getAttribute('aria-level')).toBe('1'));
    expect(names()).toEqual(['Mill', 'North', 'Harbour', 'South']);
  });

  it('closes off the places it cannot go to, and says why', async () => {
    const user = await openMove(HARBOUR);
    expect(isOff(await place(/North/))).toBe(true);
    await user.type(screen.getByRole('searchbox', { name: 'Search for the new place' }), 'dock');
    expect(isOff(await place(/Dock/))).toBe(true);
    expect(screen.getByText('A team cannot go under itself or inside itself')).toBeTruthy();
    expect(button('Move team')).toHaveProperty('disabled', true);
  });

  it('says why when the API finds a cycle someone else made, and leaves the tree alone', async () => {
    refuse('inside_itself');
    const user = await openMove(HARBOUR);
    await user.click(await place(/South/));
    await user.click(button('Move team'));
    expect((await screen.findByRole('alert')).textContent).toContain('cannot go under itself');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(row('Harbour').getAttribute('aria-level')).toBe('2');
  });
});

describe('deleting a unit', () => {
  it('asks first, then takes it out of the tree and moves focus to the unit above', async () => {
    answer({ kind: 'done', unit: null });
    const { user } = show(UNITS, { unit: MILL });
    await waitFor(() => expect(names()).toContain('Mill'));
    await choose(user, 'Delete');
    expect(changeUnitAction).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete team' }),
    );
    await waitFor(() => expect(names()).toEqual(['North', 'Harbour', 'South']));
    await waitFor(() => expect(document.activeElement).toBe(row('North')));
  });

  it('only tells, and offers no delete, when it already knows what is in the way', async () => {
    const { user } = show(UNITS, { unit: NORTH });
    await choose(user, 'Delete');
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByText('North cannot be deleted yet')).toBeTruthy();
    expect(dialog.getByText('This team still has 2 teams under it. Move or remove them first.'));
    expect(dialog.queryByRole('button', { name: 'Delete team' })).toBeNull();
    await user.click(dialog.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(changeUnitAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(more());
  });

  it('reads the card again on Reload, and asks once nothing is in the way', async () => {
    const { user, api } = show(UNITS, { unit: NORTH });
    await choose(user, 'Delete');
    const dialog = within(screen.getByRole('alertdialog'));
    api.units = [{ ...NORTH, childCount: 0 }];
    await user.click(dialog.getByRole('button', { name: 'Reload' }));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    expect(dialog.getByText('Delete North?')).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Delete team' })).toBeTruthy();
    // A second press of Enter must not land on the button that deletes.
    expect(document.activeElement).toBe(dialog.getByRole('button', { name: 'Cancel' }));
    expect(changeUnitAction).not.toHaveBeenCalled();
  });

  it('names a manager in the way before asking, when the card lists one', async () => {
    const { user } = show(UNITS, { unit: SOUTH, managers: [aHolder()] });
    await choose(user, 'Delete');
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByText(/still has someone who manages it.*on the Roles page/)).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'Delete team' })).toBeNull();
  });

  it('stops offering to delete once the API says the unit is in use', async () => {
    const inUse = { ...NOTHING, roles: true };
    answer({ kind: 'refused', refusal: { reason: 'in_use', inUse } });
    const { user } = show(UNITS, { unit: SOUTH });
    await choose(user, 'Delete');
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete team' }));
    expect((await screen.findByRole('alert')).textContent).toContain('someone who manages it');
    expect(within(dialog).queryByRole('button', { name: 'Delete team' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(dialog.textContent?.match(/This team still has/g)).toHaveLength(1);
    expect(names()).toEqual(['North', 'South']);
  });

  it('offers to delete again on Reload after a refusal, once the card says nothing is in the way', async () => {
    const inUse = { ...NOTHING, people: 2 };
    answer({ kind: 'refused', refusal: { reason: 'in_use', inUse } });
    const { user, api } = show(UNITS, { unit: SOUTH });
    await choose(user, 'Delete');
    const dialog = within(screen.getByRole('alertdialog'));
    await user.click(dialog.getByRole('button', { name: 'Delete team' }));
    await screen.findByRole('alert');
    // The refusal makes the server read the card again, so it now has the new count.
    api.units = [{ ...SOUTH, memberCount: 2 }];
    act(() => navigation.refresh());
    api.units = [SOUTH];
    await user.click(dialog.getByRole('button', { name: 'Reload' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(dialog.getByRole('button', { name: 'Delete team' })).toBeTruthy();
  });

  it.each([
    ['a course', { rules: true }, /courses assigned to it.*under "Assigned to"/],
    ['a learning path', { paths: true }, /learning paths assigned to it.*Whoever runs your LMS/],
    ['a sign-in group', { mappings: true }, /sign-in groups that.*under "Roles from groups"/],
    ['something unknown', { other: true }, /this page cannot name still uses this team/],
  ])('names %s in the way, and does not ask to try again', async (_what, held, words) => {
    answer({ kind: 'refused', refusal: { reason: 'in_use', inUse: { ...NOTHING, ...held } } });
    const { user } = show(UNITS, { unit: SOUTH });
    await choose(user, 'Delete');
    const dialog = within(screen.getByRole('alertdialog'));
    await user.click(dialog.getByRole('button', { name: 'Delete team' }));
    const said = (await screen.findByRole('alert')).textContent;
    expect(said).toMatch(words);
    expect(said).not.toContain('Try again');
    expect(dialog.queryByRole('button', { name: 'Delete team' })).toBeNull();
    expect(dialog.getByText('South cannot be deleted yet')).toBeTruthy();
    expect(dialog.queryByText(/This cannot be undone/)).toBeNull();
  });

  it('still offers to try again after an answer that may change', async () => {
    answer({ kind: 'refused', refusal: { reason: 'conflict' } });
    const { user } = show(UNITS, { unit: SOUTH });
    await choose(user, 'Delete');
    const dialog = within(screen.getByRole('alertdialog'));
    await user.click(dialog.getByRole('button', { name: 'Delete team' }));
    await screen.findByRole('alert');
    expect(dialog.getByRole('button', { name: 'Delete team' })).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });
});

describe('adding a unit', () => {
  it('shows a saved team after retrying a try without an answer', async () => {
    vi.mocked(changeUnitAction).mockRejectedValueOnce(new Error('lost'));
    const { user, api } = show([...UNITS]);
    await user.click(button('Add team'));
    const field = screen.getByRole('textbox', { name: 'Name' });
    await user.type(field, 'Quay');
    await user.click(button('Add'));
    await screen.findByText(/may or may not have been saved/);
    api.units.splice(1, 0, aUnit({ name: 'Quay' }));
    refuse('name_taken');
    await user.click(button('Add'));
    expect((await screen.findByRole('alert')).textContent).toContain(MAYBE_YOURS);
    await user.type(field, 's');
    await user.click(button('Add'));
    expect((await screen.findByRole('alert')).textContent).toContain('already has this name');
    await user.click(button('Cancel'));
    await waitFor(() => expect(names()).toEqual(['North', 'Quay', 'South']));
  });

  it('retries a failed reread of the parent and keeps the new team reachable on its next page', async () => {
    const parent = { ...SOUTH, childCount: 25 };
    const children = Array.from({ length: 25 }, (_, index) =>
      aChild(parent, { name: `Team ${index + 1}` }),
    );
    const { user, api } = show([NORTH, parent, HARBOUR, MILL, DOCK, ...children]);
    row('North').focus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(row('Harbour')).toBeTruthy());
    await user.click(row('South'));
    await choose(user, 'Add a team inside');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'West');
    vi.mocked(changeUnitAction).mockRejectedValueOnce(new Error('lost'));
    await user.click(button('Add'));
    await screen.findByText(/may or may not have been saved/);

    api.units.push(aChild(parent, { name: 'West' }));
    api.down = true;
    refuse('name_taken');
    await user.click(button('Add'));
    await screen.findByText(MAYBE_YOURS);
    await user.click(button('Cancel'));
    const retry = row('These teams could not be loaded');
    api.down = false;
    await user.click(retry);
    await waitFor(() => expect(row('Show more teams')).toBeTruthy());
    await user.click(row('Show more teams'));

    await waitFor(() => expect(row('West').getAttribute('aria-setsize')).toBe('26'));
    expect(row('North').getAttribute('aria-expanded')).toBe('true');
    expect(row('South').getAttribute('aria-selected')).toBe('true');
    expect(row('Harbour')).toBeTruthy();
    const cursors = api.asked
      .filter((query) => query.get('view') === 'units' && query.get('parent') === parent.id)
      .map((query) => query.get('cursor'));
    expect(cursors).toEqual([null, null, '25']);
  });

  it('adds it under the chosen unit and opens its card', async () => {
    const added = aChild(SOUTH, { name: 'Quay' });
    answer({ kind: 'done', unit: added });
    const { user, api } = show(UNITS, { unit: SOUTH });
    await choose(user, 'Add a team inside');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Quay');
    api.units.push(added);
    await user.click(button('Add'));
    expect(changeUnitAction).toHaveBeenCalledWith({
      kind: 'create',
      name: 'Quay',
      unitKind: 'team',
      parentId: SOUTH.id,
    });
    await waitFor(() => expect(names()).toEqual(['North', 'South', 'Quay']));
    expect(await screen.findByRole('region', { name: 'Quay' })).toBeTruthy();
  });

  it('drops the refusal as soon as the name is edited, until the next one', async () => {
    refuse('name_taken');
    const { user } = show(UNITS);
    await user.click(button('Add team'));
    const field = screen.getByRole('textbox', { name: 'Name' });
    await user.type(field, 'North');
    await user.click(button('Add'));
    await screen.findByRole('alert');
    await user.type(field, 'e');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(button('Add'));
    expect((await screen.findByRole('alert')).textContent).toContain('already has this name');
  });

  it('drops the refusal under another team too, as soon as the name is edited', async () => {
    refuse('name_taken');
    const { user } = show(UNITS, { unit: NORTH });
    await choose(user, 'Add a team inside');
    const field = screen.getByRole('textbox', { name: 'Name' });
    await user.type(field, 'Mill');
    await user.click(button('Add'));
    await screen.findByRole('alert');
    await user.type(field, 's');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(button('Add'));
    expect((await screen.findByRole('alert')).textContent).toContain('already has this name');
  });

  it('adds a team at the top with just its name and keeps it fixed while saving', async () => {
    vi.mocked(changeUnitAction).mockReturnValue(Promise.withResolvers<UnitChangeResult>().promise);
    const { user } = show(UNITS);
    await user.click(button('Add team'));
    const dialog = within(screen.getByRole('dialog'));
    const words = dialog.getAllByRole('button').map((one) => one.textContent);
    expect(words.filter(Boolean)).toEqual(['Cancel', 'Add']);
    expect(dialog.queryByRole('radio')).toBeNull();
    expect(dialog.queryByRole('button', { name: /^Kind/ })).toBeNull();
    const field = screen.getByRole('textbox', { name: 'Name' });
    await user.type(field, 'West');
    await user.click(button('Add'));
    expect(field).toHaveProperty('readOnly', true);
    expect(changeUnitAction).toHaveBeenCalledTimes(1);
    expect(changeUnitAction).toHaveBeenCalledWith({
      kind: 'create',
      name: 'West',
      unitKind: 'team',
      parentId: null,
    });
  });

  it('offers no kinds under a team, which can hold only teams', async () => {
    refuse('name_taken');
    const team = aUnit({ name: 'Quay team', kind: 'team' });
    const { user } = show([team], { unit: team });
    await choose(user, 'Add a team inside');
    expect(screen.queryByRole('button', { name: /^Kind/ })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Dock');
    await user.click(button('Add'));
    expect(changeUnitAction).toHaveBeenCalledWith({
      kind: 'create',
      name: 'Dock',
      unitKind: 'team',
      parentId: team.id,
    });
  });
});

it('offers only to add a team inside one a sync keeps', async () => {
  const synced = aUnit({ name: 'Synced', source: 'scim' });
  const { user } = show([synced], { unit: synced });
  expect(screen.getByText(/Synced from your identity provider/)).toBeTruthy();
  await user.click(more());
  const entries = await screen.findAllByRole('menuitem');
  expect(entries.map((entry) => entry.textContent)).toEqual(['Add a team inside']);
});
