import type { OrgUnit } from '@open-lms/contracts';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { names, show } from '../../../../../../test/org-screen';
import { aChild, aUnit } from '../../../../../../test/org-units';
import { changeUnitAction } from '../../_actions/actions';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ changeUnitAction: vi.fn() }));

const NORTH = aUnit({ name: 'North' });
const SOUTH = aUnit({ name: 'South' });
const WEST = aUnit({ name: 'West' });
const under = (parent: OrgUnit) =>
  aChild(parent, { id: SOUTH.id, name: SOUTH.name, kind: SOUTH.kind });
const action = vi.mocked(changeUnitAction);
const click = async (user: ReturnType<typeof show>['user'], name: string) =>
  user.click(screen.getByRole('button', { name }));
const open = async (what: string) => {
  const { user } = show([NORTH, SOUTH, WEST], { unit: SOUTH });
  await user.click(screen.getByRole('button', { name: /^More for/ }));
  await user.click(await screen.findByRole('menuitem', { name: what }));
  return user;
};

beforeEach(() => {
  resetNavigation('/admin/organisation');
  action.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a team that someone else changed while the dialog was open', () => {
  it('has their name in the tree, and the typed one in the dialog', async () => {
    const theirs = { ...SOUTH, name: 'South bank' };
    action.mockResolvedValueOnce({ kind: 'changed_meanwhile', unit: theirs });
    action.mockResolvedValueOnce({ kind: 'done', unit: { ...SOUTH, name: 'South coast' } });
    const user = await open('Rename');
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    await user.clear(field);
    await user.type(field, 'South coast');
    await click(user, 'Save name');

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Someone else changed this team meanwhile');
    expect(alert.textContent).toContain('Name is now “South bank”.');
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe(
      'South coast',
    );
    expect(names()).toContain('South bank');

    await click(user, 'Save name');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const rename = { kind: 'rename', id: SOUTH.id, name: 'South coast' };
    expect(action.mock.calls).toEqual([
      [{ ...rename, was: 'South' }],
      [{ ...rename, was: 'South bank' }],
    ]);
  });

  it('is shown where they moved it, and the chosen place stays chosen', async () => {
    const theirs = under(NORTH);
    action.mockResolvedValueOnce({ kind: 'changed_meanwhile', unit: theirs });
    action.mockResolvedValueOnce({ kind: 'done', unit: under(WEST) });
    const user = await open('Move');
    await user.click(await screen.findByRole('radio', { name: /West/ }));
    await click(user, 'Move team');

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Its place is now “North”.');
    expect(screen.getByRole('radio', { name: /West/ }).getAttribute('aria-checked')).toBe('true');

    await click(user, 'Move team');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const move = { kind: 'move', id: SOUTH.id, parentId: WEST.id };
    expect(action.mock.calls).toEqual([[{ ...move, was: null }], [{ ...move, was: NORTH.id }]]);
  });
});
