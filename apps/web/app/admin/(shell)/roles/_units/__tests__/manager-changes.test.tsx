import type { OrgUnit, Person, UnitRoleHolder } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { aHolder, aUnit } from '../../../../../../test/org-units';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { findPeopleAction } from '../../../people/_pick/actions';
import { changeUnitRoleAction } from '../../_actions/actions';
import type { UnitRoleResult } from '../../_actions/unit-role';
import type { UnitView } from '../../_state/load-unit';
import { UnitManagers } from '../UnitManagers';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));
vi.mock('../../_actions/actions', () => ({
  findUnitsAction: vi.fn(),
  changeUnitRoleAction: vi.fn(),
}));

const team = aUnit({ name: 'Support', kind: 'team' });
const manager = aHolder({ displayName: 'Pat Lee' });
const candidate = aPerson({ displayName: 'Sam Lee' });
const view = (unit: OrgUnit, managers: UnitRoleHolder[], more = false): UnitView => ({
  kind: 'unit',
  unit,
  managers,
  more,
});
const panel = (data: UnitView) => (
  <UnitManagers
    state={{ role: 'manager', after: null, unit: data.kind === 'unit' ? data.unit.id : team.id }}
    view={data}
    viewer={personWith('admin')}
  />
);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const change = vi.mocked(changeUnitRoleAction);

async function pick(person: Person) {
  vi.mocked(findPeopleAction).mockResolvedValue({ kind: 'found', items: [person], next: null });
  await userEvent.click(button(/^Make someone a manager/));
  await userEvent.type(screen.getByRole('combobox', { name: 'Find a person' }), 'Sam');
  await userEvent.click(await screen.findByRole('option', { name: /Sam Lee/ }));
}

async function remove() {
  await userEvent.click(button(/^Remove Pat Lee/));
  await userEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove manager' }),
  );
}

beforeEach(() => {
  resetNavigation('/admin/roles');
  change.mockReset();
});
afterEach(cleanup);

it('warns before granting team access that the pending invite will stop working', async () => {
  const now = Date.now();
  const invite = {
    sentAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(),
    sendCount: 1,
    mail: 'sent',
  } as const;
  renderInTheme(panel(view(team, [])));
  await pick({ ...candidate, status: 'invited', hasSignedIn: false, invite });
  const question = screen.getByRole('alertdialog', { name: 'Make Sam Lee a manager of Support?' });
  expect(question.textContent).toMatch(/open invite stops working.*Send a new one/);
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(change).not.toHaveBeenCalled();
});

it('reports an unanswered grant even when the person has no row in the empty team', async () => {
  change.mockRejectedValue(new Error('connection lost'));
  renderInTheme(panel(view(team, [])));
  await pick(candidate);
  await userEvent.click(button('Make manager'));
  expect((await screen.findByRole('alert')).textContent).toMatch(
    /may or may not have been saved.*Reload/,
  );
  expect(change).toHaveBeenCalledExactlyOnceWith(team.id, candidate.id, 'give');
  expect(screen.queryByText(/Sam Lee is now a manager/)).toBeNull();
});

it('keeps the explanation when a removal races with the last manager disappearing', async () => {
  change.mockResolvedValue({ kind: 'gone' });
  const { rerender } = renderInTheme(panel(view(team, [manager])));
  await remove();
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
  rerender(panel(view(team, [])));
  expect(screen.getByText('No one manages this unit yet.')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toMatch(/role was already removed/);
});

it('does not report a late removal from one team against the same manager in another', async () => {
  const other = aUnit({ name: 'Training', kind: 'team' });
  const answer = Promise.withResolvers<UnitRoleResult>();
  change.mockReturnValue(answer.promise);
  const { rerender } = renderInTheme(panel(view(team, [manager])));
  await remove();
  expect(change).toHaveBeenCalledWith(team.id, manager.id, 'remove');
  rerender(panel(view(other, [manager])));
  await act(async () => answer.resolve({ kind: 'removed', still: [] }));
  expect(button('Remove Pat Lee as a manager of Training')).toBeTruthy();
  expect(screen.queryByText(/Pat Lee is no longer/)).toBeNull();
});

it('replaces stale manager controls with a retry when the list cannot be read', async () => {
  const { rerender } = renderInTheme(panel(view(team, [manager])));
  rerender(panel({ kind: 'problem', problem: { kind: 'error', requestId: 'req-41' } }));
  expect(screen.getByText('req-41')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Remove|^Make someone/ })).toBeNull();
  expect(screen.queryByText('No one manages this unit yet.')).toBeNull();
  await userEvent.click(button('Try again'));
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
});

it('warns that a full page of managers is incomplete only while more exist', () => {
  const managers = Array.from({ length: 100 }, (_, index) =>
    aHolder({ displayName: 'Manager ' + index }),
  );
  const { rerender } = renderInTheme(panel(view(team, managers, true)));
  expect(screen.getByText(/Only the first 100 managers/)).toBeTruthy();
  rerender(panel(view(team, managers)));
  expect(screen.queryByText(/Only the first 100 managers/)).toBeNull();
});
