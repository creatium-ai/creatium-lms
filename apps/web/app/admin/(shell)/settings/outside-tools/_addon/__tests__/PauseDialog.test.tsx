import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aTool, TOOL_ID } from '../../../../../../../test/outside-tools';
import { renderInTheme } from '../../../../../../../test/render';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import { ToolsScreen } from '../../_screen/ToolsScreen';
import type { OutsideTool } from '../../_state/tool';
import { pauseAddonAction } from '../actions';
import { PAUSE, REMOVE_ADDON, RESUME } from '../stop-copy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({}));
vi.mock('../actions', () => ({ pauseAddonAction: vi.fn() }));

const ENTRY: ShellEntry = {
  key: 'outside-tools',
  label: 'Outside tools',
  path: '/admin/settings/outside-tools',
  icon: 'gear',
  summary: 'What a course can open',
};
const actor = userEvent.setup();
type Stopped = NonNullable<OutsideTool['addon']>['stopped'];
const addon = (stopped?: Stopped) =>
  aTool({ addon: { maker: 'Example Learning', domain: 'tool.example.org', stopped } });
const show = (tool: OutsideTool) =>
  renderInTheme(
    <ToolsScreen
      entry={ENTRY}
      view={{ kind: 'list', tools: [tool], sharesPersonData: true }}
      canMakeCourse={false}
    />,
  );
async function menu(tool: OutsideTool): Promise<(string | null)[]> {
  show(tool);
  await actor.click(screen.getByRole('button', { name: 'Actions for Practice coach' }));
  return screen.getAllByRole('menuitem').map(({ textContent }) => textContent);
}
const choose = (name: string) => actor.click(screen.getByRole('menuitem', { name }));

beforeEach(() => {
  vi.mocked(pauseAddonAction).mockReset().mockResolvedValue({ kind: 'paused' });
});
afterEach(cleanup);

it.each([
  ['a tool added by hand', aTool(), ['Our addresses', 'Edit', 'Test connection', 'Remove']],
  ['an add-on', addon(), ['Our addresses', 'Edit', 'Test connection', 'Pause', 'Remove']],
  ['a paused one', addon('paused'), ['Our addresses', 'Edit', 'Turn back on', 'Remove']],
  ['one that is not listed', addon('not_listed'), ['Our addresses', 'Edit', 'Remove']],
])('offers what can be done with %s', async (_, tool, items) => {
  expect(await menu(tool)).toEqual(items);
});

it('names what stops and what stays before it pauses one', async () => {
  await menu(addon());
  await choose('Pause');
  expect(screen.getByText(PAUSE.text)).toBeTruthy();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(pauseAddonAction).not.toHaveBeenCalled();
  await actor.click(screen.getByRole('button', { name: 'Pause' }));
  expect(pauseAddonAction).toHaveBeenCalledWith(TOOL_ID, true);
  expect((await screen.findAllByText(PAUSE.done)).length).toBeGreaterThan(0);
});

it('turns one back on', async () => {
  await menu(addon('paused'));
  expect(screen.getByText(/^Paused:/)).toBeTruthy();
  await choose('Turn back on');
  await actor.click(screen.getByRole('button', { name: 'Turn back on' }));
  expect(pauseAddonAction).toHaveBeenCalledWith(TOOL_ID, false, false);
  expect((await screen.findAllByText(RESUME.done)).length).toBeGreaterThan(0);
});

it('drops what waited only when that is ticked', async () => {
  await menu(addon('paused'));
  await choose('Turn back on');
  const box = screen.getByRole<HTMLInputElement>('checkbox', { name: RESUME.drop });
  expect(box.checked).toBe(false);
  await actor.click(box);
  await actor.click(screen.getByRole('button', { name: 'Turn back on' }));
  expect(pauseAddonAction).toHaveBeenCalledWith(TOOL_ID, false, true);
});

it('says what goes and what stays before it removes one', async () => {
  await menu(addon());
  await choose('Remove');
  expect(screen.getByText(REMOVE_ADDON)).toBeTruthy();
});

it('tells the admin of one that the server no longer allows', () => {
  show(addon('not_listed'));
  expect(screen.getByText(/^Your server no longer allows Practice coach\./)).toBeTruthy();
  expect(screen.getByText(/^Stopped:/)).toBeTruthy();
});
