import type { Assignment } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { aPath, ASSIGNMENT_ID, PATH_ID } from '../../../../../../../test/learning-paths';
import { renderInTheme } from '../../../../../../../test/render';
import { PathTop } from '../../_path/PathTop';
import { assignPathAction, unassignPathAction } from '../../_actions/actions';
import { PathAssigned } from '../PathAssigned';
import { PathNews } from '../path-news';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({
  assignPathAction: vi.fn(),
  unassignPathAction: vi.fn(),
}));

afterEach(cleanup);

const EVERYONE: Assignment = {
  id: ASSIGNMENT_ID,
  pathId: PATH_ID,
  target: { kind: 'organisation' },
  due: { kind: 'none' },
  createdAt: '2026-12-01T09:00:00.000Z',
};
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

it('says only the last of what was done at the top of the page and in its list', async () => {
  vi.mocked(assignPathAction).mockResolvedValue({ kind: 'assigned', created: true });
  vi.mocked(unassignPathAction).mockResolvedValue({ kind: 'done' });
  renderInTheme(
    <PathNews>
      <PathTop path={aPath()} isGiven canAssign canGive>
        <nav aria-label="Breadcrumbs" />
      </PathTop>
      <PathAssigned
        pathId={PATH_ID}
        view={{ kind: 'assigned', assignments: [EVERYONE], more: false }}
        canAssign
        hasCourses
      />
    </PathNews>,
  );
  await click('Assign path');
  await userEvent.click(screen.getByRole('radio', { name: 'Everyone in the organization' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Assign' }));
  expect(await screen.findByText('Everyone now has this path.')).toBeTruthy();

  await click('Actions for Everyone');
  await userEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
  const question = within(screen.getByRole('alertdialog'));
  await userEvent.click(question.getByRole('button', { name: 'Remove' }));
  expect(await screen.findByText('Everyone no longer has this path.')).toBeTruthy();
  expect(screen.queryByText('Everyone now has this path.')).toBeNull();
});
