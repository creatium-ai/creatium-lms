import { ROLES, type Role } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { aMapping, UNIT_ID } from '../../../../../../../test/sign-in';
import type { Loaded, MappingRow } from '../../_state/load';
import { MappingsCard } from '../MappingsCard';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({
  addMappingAction: vi.fn(),
  changeMappingRoleAction: vi.fn(),
  removeMappingAction: vi.fn(),
}));

const row = (changes: Partial<MappingRow> = {}): MappingRow => ({
  ...aMapping(),
  savedRole: 'admin',
  unitName: null,
  ...changes,
});
const listOf = (...items: MappingRow[]): Loaded<MappingRow> => ({ kind: 'list', items });
/** Opens the row, as a person does before anything in it can be used. */
const unfold = () => fireEvent.click(screen.getByRole('button', { name: /^Roles from groups/ }));
const show = (rows: Loaded<MappingRow>, roles: Role[] = [...ROLES]) => {
  renderInTheme(<MappingsCard view={{ roles, rows }} />);
  // A list that could not be read has opened the row already.
  if (rows.kind === 'list') {
    unfold();
  }
};
const rows = () =>
  within(screen.getByRole('list', { name: 'Groups that give a role' })).getAllByRole('listitem');

beforeEach(() => Object.values(router).forEach((mock) => mock.mockReset()));
afterEach(cleanup);

describe('the row for roles from groups', () => {
  it('is a section named for what it holds', () => {
    show(listOf());
    expect(screen.getByRole('region', { name: 'Roles from groups' })).toBeTruthy();
  });

  it('starts closed, with how many groups give a role beside its name', () => {
    const two = [row(), row({ id: '6a1f0c52-8f0e-4d5e-9a57-2f1f8f0c0a02', role: 'author' })];
    show(listOf(...two, row({ id: '6a1f0c52-8f0e-4d5e-9a57-2f1f8f0c0a03', groupPath: '/IT' })));
    unfold();
    const toggle = screen.getByRole('button', { name: 'Roles from groups 2 groups' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('lists each group with the role it gives', () => {
    show(
      listOf(
        row(),
        row({ id: '6a1f0c52-8f0e-4d5e-9a57-2f1f8f0c0a02', groupPath: '/Authors', role: 'author' }),
      ),
    );
    expect(rows().map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^\/LMS-Admins.*gives Admin/),
      expect.stringMatching(/^\/Authors.*gives Creator/),
    ]);
  });

  it('offers to change the role and to remove each mapping, named for its group', () => {
    show(listOf(row()));
    expect(screen.getByRole('button', { name: 'Change role for /LMS-Admins' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove the mapping for /LMS-Admins' })).toBeTruthy();
  });

  it('keeps an admin mapping to read only for someone who may not give that role', () => {
    const items = listOf(row({ groupPath: '/IT', role: 'admin' }));
    show(items, ['author', 'manager']);
    expect(rows()[0]?.textContent).toMatch(/gives Admin.*Only an admin can change this/);
    expect(within(rows()[0] as HTMLElement).queryByRole('button')).toBeNull();
    cleanup();
    show(items);
    expect(within(rows()[0] as HTMLElement).getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByText(/Only an admin/)).toBeNull();
  });

  it('names the team a role is held over, where only that one role can be held', () => {
    show(listOf(row({ role: 'manager', orgUnitId: UNIT_ID, unitName: 'Sales' })));
    expect(rows()[0]?.textContent).toContain('gives Manager over Sales');
    expect(screen.queryByRole('button', { name: /^Change role/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Remove the mapping/ })).toBeTruthy();
  });

  it('says no groups are mapped yet, and what a mapping does', () => {
    show(listOf());
    expect(screen.getByText('No groups are mapped yet')).toBeTruthy();
    expect(
      screen.getByText('Map a group to give everyone in it a role when they sign in.'),
    ).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a mapping' })).toBeTruthy();
  });

  it('says why the mappings could not be read, with a way to try again', () => {
    show({ kind: 'problem', problem: { kind: 'unavailable', reason: 'network' } });
    expect(
      screen
        .getByRole('button', { name: 'Roles from groups Not loaded' })
        .getAttribute('aria-expanded'),
    ).toBe('true');
    expect(screen.getByText('We could not reach the server')).toBeTruthy();
    expect(screen.getByText(/The group mappings could not be loaded/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a mapping' })).toBeNull();
  });

  it('gives the reference of an error, for support', () => {
    show({ kind: 'problem', problem: { kind: 'error', requestId: 'req-7' } });
    expect(screen.getByText('req-7')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy reference' })).toBeTruthy();
  });
});
