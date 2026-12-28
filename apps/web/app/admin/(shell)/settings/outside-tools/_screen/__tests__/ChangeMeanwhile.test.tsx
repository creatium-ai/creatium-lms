import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aTool, TOOL_ID } from '../../../../../../../test/outside-tools';
import { renderInTheme } from '../../../../../../../test/render';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import { changeToolAction } from '../../_actions/actions';
import type { OutsideTool } from '../../_state/tool';
import { ToolsScreen } from '../ToolsScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({
  addToolAction: vi.fn(),
  changeToolAction: vi.fn(),
  removeToolAction: vi.fn(),
  testToolAction: vi.fn(),
}));

const HOME = 'https://tool.example.org/launch';
const [MINE, THEIRS] = [`${HOME}/mine`, `${HOME}/theirs`];
const ENTRY: ShellEntry = {
  key: 'outside-tools',
  label: 'Outside tools',
  path: '/admin/settings/outside-tools',
  icon: 'gear',
  summary: 'What a course can open',
};
const OPENED = aTool({ redirectUris: [HOME] });
const THERE = aTool({ name: 'Sales coach', redirectUris: [HOME, THEIRS] });

const actor = userEvent.setup();
const dialog = () => within(screen.getByRole('dialog'));
const lines = () => dialog().getByRole<HTMLInputElement>('textbox', { name: 'Redirect addresses' });
const save = () => actor.click(dialog().getByRole('button', { name: 'Save' }));
const sent = () => vi.mocked(changeToolAction).mock.calls;

async function edit(typed: string, tool: OutsideTool = OPENED): Promise<void> {
  const view = { kind: 'list' as const, tools: [tool], sharesPersonData: true };
  renderInTheme(<ToolsScreen entry={ENTRY} view={view} canMakeCourse={false} />);
  await actor.click(screen.getByRole('button', { name: 'Actions for Practice coach' }));
  await actor.click(screen.getByRole('menuitem', { name: 'Edit' }));
  await actor.clear(lines());
  await actor.type(lines(), typed);
}

beforeEach(() => vi.mocked(changeToolAction).mockReset());
afterEach(cleanup);

describe('saving a tool that someone else saved meanwhile', () => {
  it('names the field, keeps what was typed, and saves over theirs when asked again', async () => {
    vi.mocked(changeToolAction)
      .mockResolvedValueOnce({ kind: 'meanwhile', now: THERE })
      .mockResolvedValue({ kind: 'changed' });
    await edit(`${HOME}\n${MINE}`);
    await save();
    const said = await dialog().findByRole('alert');
    expect(said.textContent).toContain('Someone else changed this tool meanwhile');
    expect(said.textContent).toContain(`The list of redirect addresses is now ${HOME}, ${THEIRS}.`);
    expect(lines().value).toBe(`${HOME}\n${MINE}`);
    expect(dialog().getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe(
      'Sales coach',
    );
    await save();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const body = { redirectUris: [HOME, MINE], was: { redirectUris: [HOME, THEIRS] } };
    expect(sent()[1]?.slice(0, 2)).toEqual([TOOL_ID, body]);
  });

  it('asks nothing when the change there is what a save of its own stored', async () => {
    vi.mocked(changeToolAction)
      .mockResolvedValueOnce({ kind: 'refused', reason: 'unreachable', requestId: null })
      .mockResolvedValueOnce({
        kind: 'meanwhile',
        now: aTool({ redirectUris: [HOME, THEIRS] }),
      })
      .mockResolvedValue({ kind: 'changed' });
    await edit(`${HOME}\n${THEIRS}`);
    await save();
    await dialog().findByRole('alert');
    await actor.type(lines(), `\n${MINE}`);
    await save();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()).toHaveLength(3);
    expect(sent()[2]?.[1]).toEqual({
      redirectUris: [HOME, THEIRS, MINE],
      was: { redirectUris: [HOME, THEIRS] },
    });
  });

  it('says that theirs could not be read', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'meanwhile', now: null });
    await edit(MINE);
    await save();
    expect((await dialog().findByRole('alert')).textContent).toContain('changed this tool');
    expect(lines().value).toBe(MINE);
  });
});
