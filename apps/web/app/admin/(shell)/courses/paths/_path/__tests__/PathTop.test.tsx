import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { aPath } from '../../../../../../../test/learning-paths';
import { renderInTheme } from '../../../../../../../test/render';
import { PathTop } from '../PathTop';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({
  assignPathAction: vi.fn(),
  deletePathAction: vi.fn(),
  savePathAction: vi.fn(),
}));

afterEach(cleanup);

const openMenu = async (isGiven: boolean) => {
  renderInTheme(
    <PathTop path={aPath()} isGiven={isGiven} canAssign>
      <nav aria-label="Breadcrumbs" />
    </PathTop>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Actions for this path' }));
};

it('has the way back over the path, and the menu last of what is done with it', () => {
  renderInTheme(
    <PathTop path={aPath()} isGiven={false} canAssign>
      <nav aria-label="Breadcrumbs" />
    </PathTop>,
  );
  const back = screen.getByRole('navigation', { name: 'Breadcrumbs' });
  const details = screen.getByRole('group', { name: 'Learning path details' });
  expect(back.compareDocumentPosition(details)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  const buttons = within(details).getAllByRole('button');
  expect(buttons.at(-1)?.getAttribute('aria-label')).toBe('Actions for this path');
});

it('offers to assign the path only to someone who may, once it can be', async () => {
  const top = (canGive: boolean) => (
    <PathTop path={aPath()} isGiven={false} canAssign canGive={canGive}>
      <nav aria-label="Breadcrumbs" />
    </PathTop>
  );
  renderInTheme(top(false));
  expect(screen.queryByRole('button', { name: 'Assign path' })).toBeNull();
  cleanup();
  renderInTheme(top(true));
  await userEvent.click(screen.getByRole('button', { name: 'Assign path' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('offers to delete a path that nobody has', async () => {
  await openMenu(false);
  const item = screen.getByRole('menuitem', { name: 'Delete path' });
  expect(item.getAttribute('aria-disabled')).toBeNull();
});

it('keeps Delete path in the menu of a path somebody has, saying why it cannot be used', async () => {
  await openMenu(true);
  const item = screen.getByRole('menuitem', { name: 'Delete path Take it from everyone first.' });
  expect(item.getAttribute('aria-disabled')).toBe('true');
});

it('edits the details', async () => {
  renderInTheme(
    <PathTop path={aPath()} isGiven={false} canAssign>
      <nav aria-label="Breadcrumbs" />
    </PathTop>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  expect(screen.getByRole('dialog', { name: 'Edit details' })).toBeTruthy();
});
