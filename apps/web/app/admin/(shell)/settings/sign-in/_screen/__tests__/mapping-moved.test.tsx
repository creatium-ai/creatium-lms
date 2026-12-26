import { ROLES } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { aMapping, MAPPING_ID } from '../../../../../../../test/sign-in';
import { changeMappingRoleAction, removeMappingAction } from '../../_actions/actions';
import type { MappingRow } from '../../_state/load';
import { MappingsCard } from '../MappingsCard';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({
  addMappingAction: vi.fn(),
  changeMappingRoleAction: vi.fn(),
  removeMappingAction: vi.fn(),
}));

const MOVED = { kind: 'refused', reason: 'moved', requestId: null } as const;
const TOLD = /What \/LMS-Admins gives was changed after you opened it, so nothing was saved/;
// The page shows Admin for both admin roles; the API compares the one it has.
const opened: MappingRow = { ...aMapping(), savedRole: 'it_admin', unitName: null };
const newer: MappingRow = { ...opened, role: 'manager', savedRole: 'manager' };
const card = (row: MappingRow) => (
  <MappingsCard view={{ roles: [...ROLES], rows: { kind: 'list', items: [row] } }} />
);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

function show() {
  const page = renderInTheme(card(opened));
  fireEvent.click(screen.getByRole('button', { name: /^Roles from groups/ }));
  return () => page.rerender(card(newer));
}

async function saveCreator(): Promise<void> {
  await press('Change role for /LMS-Admins');
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('combobox'));
  await userEvent.click(await screen.findByRole('option', { name: /^Creator/ }));
  await press('Save role');
}

beforeEach(() => {
  vi.mocked(changeMappingRoleAction).mockReset().mockResolvedValue(MOVED);
  vi.mocked(removeMappingAction).mockReset().mockResolvedValue(MOVED);
  router.refresh.mockReset();
});
afterEach(cleanup);

it('closes the form on a role that was changed meanwhile, and shows the one it gives', async () => {
  const drawAgain = show();
  await saveCreator();
  expect(changeMappingRoleAction).toHaveBeenCalledWith(MAPPING_ID, 'author', 'it_admin');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('alert').textContent).toMatch(TOLD);
  expect(router.refresh).toHaveBeenCalled();
  drawAgain();
  expect(screen.getByRole('listitem').textContent).toContain('Manager');
});

it('keeps a mapping that gives another role than the question named, and asks anew', async () => {
  const drawAgain = show();
  await press('Remove the mapping for /LMS-Admins');
  await press('Remove mapping');
  expect(removeMappingAction).toHaveBeenCalledWith(MAPPING_ID, 'it_admin');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.getByRole('alert').textContent).toMatch(TOLD);
  expect(router.refresh).toHaveBeenCalled();
  drawAgain();
  await press('Remove the mapping for /LMS-Admins');
  expect(screen.getByText(/The Manager role this group gave is taken away/)).toBeTruthy();
});
