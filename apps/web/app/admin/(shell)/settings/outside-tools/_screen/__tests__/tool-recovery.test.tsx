import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../../test/next-navigation';
import { anLtiTool, aTool, TOOL_ID } from '../../../../../../../test/outside-tools';
import { renderInTheme } from '../../../../../../../test/render';
import { removeToolAction, testToolAction } from '../../_actions/actions';
import { ToolsCard } from '../ToolsCard';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ removeToolAction: vi.fn(), testToolAction: vi.fn() }));

const works = { kind: 'tested', check: { login: 'answers', key: 'usable' } } as const;
const button = (name: string) => screen.getByRole('button', { name });
const show = (tools = [aTool()]) =>
  renderInTheme(<ToolsCard kind="list" tools={tools} sharesPersonData canMakeCourse={false} />);

async function choose(action: string, name = 'Practice coach') {
  await userEvent.click(button('Actions for ' + name));
  await userEvent.click(screen.getByRole('menuitem', { name: action }));
}

beforeEach(() => {
  resetNavigation('/admin/settings/outside-tools');
  vi.mocked(removeToolAction).mockReset();
  vi.mocked(testToolAction).mockReset();
});
afterEach(cleanup);

it('lets a keyboard user review the consequences of removal and back out with Escape', async () => {
  const user = userEvent.setup();
  show();
  await user.tab();
  await user.tab();
  expect(document.activeElement).toBe(button('Actions for Practice coach'));
  await user.keyboard('{Enter}{End}{Enter}');
  const question = await screen.findByRole('alertdialog', { name: 'Remove Practice coach?' });
  expect(question.textContent).toMatch(/no longer send results.*new addresses.*finished is kept/);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(removeToolAction).not.toHaveBeenCalled();
  expect(button('Actions for Practice coach')).toBeTruthy();
});

it('replaces a successful connection check with the new failure on retry', async () => {
  vi.mocked(testToolAction).mockResolvedValueOnce(works).mockResolvedValueOnce({
    kind: 'refused',
    reason: 'failed',
    requestId: 'req-53',
  });
  show();
  await choose('Test connection');
  await userEvent.click(button('Test now'));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('status').textContent).toMatch(/key we can use/);
  await userEvent.click(button('Test again'));
  expect((await dialog.findByRole('alert')).textContent).toContain('req-53');
  expect(dialog.getByRole('status').textContent).toBe('');
  expect(button('Test now')).toBeTruthy();
});

it('starts a second tool with no findings from the first and checks the selected tool', async () => {
  const second = aTool({ name: 'Review lab', id: '32c22b29-0868-47e0-a18a-5f9fd0db3304' });
  vi.mocked(testToolAction).mockResolvedValue(works);
  show([aTool(), second]);
  await choose('Test connection');
  await userEvent.click(button('Test now'));
  await userEvent.click(button('Done'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await choose('Test connection', second.name);
  const dialog = within(screen.getByRole('dialog', { name: 'Test Review lab' }));
  expect(dialog.getByRole('status').textContent).toBe('');
  await userEvent.click(button('Test now'));
  expect(testToolAction).toHaveBeenLastCalledWith(second.id);
});

it('requires a new confirmation for the refreshed tool after a conflicting rename', async () => {
  vi.mocked(removeToolAction)
    .mockResolvedValueOnce({ kind: 'refused', reason: 'moved', requestId: null })
    .mockResolvedValueOnce({ kind: 'removed' });
  const { rerender } = show();
  await choose('Remove');
  const newer = aTool({ name: 'Review lab', updatedAt: '2027-01-01T09:00:00.000Z' });
  rerender(<ToolsCard kind="list" tools={[newer]} sharesPersonData canMakeCourse={false} />);
  expect(screen.getByRole('alertdialog', { name: 'Remove Practice coach?' })).toBeTruthy();
  await userEvent.click(button('Remove tool'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/tool changed.*not removed/i);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
  await choose('Remove', newer.name);
  expect(screen.getByRole('alertdialog', { name: 'Remove Review lab?' })).toBeTruthy();
  expect(removeToolAction).toHaveBeenCalledExactlyOnceWith(TOOL_ID, anLtiTool().updatedAt);
  await userEvent.click(button('Remove tool'));
  expect(removeToolAction).toHaveBeenLastCalledWith(TOOL_ID, newer.updatedAt);
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('The tool was removed.'));
});

it('offers a reload instead of claiming success when removal loses its reply', async () => {
  vi.mocked(removeToolAction).mockRejectedValue(new Error('offline'));
  show();
  await choose('Remove');
  await userEvent.click(button('Remove tool'));
  const warning = await screen.findByRole('alert');
  expect(warning.textContent).toMatch(/do not know whether this was saved/);
  expect(screen.queryByText('The tool was removed.')).toBeNull();
  await userEvent.click(within(warning).getByRole('button', { name: 'Reload' }));
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
  expect(removeToolAction).toHaveBeenCalledExactlyOnceWith(TOOL_ID, anLtiTool().updatedAt);
});
