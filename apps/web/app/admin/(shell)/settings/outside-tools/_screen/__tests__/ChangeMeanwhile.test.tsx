import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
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
const PICKER = 'https://tool.example.org/picker';
const NEXT_PICKER = `${PICKER}/next`;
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
const picker = () =>
  dialog().getByRole<HTMLInputElement>('textbox', { name: 'Content picker address (optional)' });
const save = () => actor.click(dialog().getByRole('button', { name: 'Save' }));
const sent = () => vi.mocked(changeToolAction).mock.calls;

async function edit(typed: string, tool: OutsideTool = OPENED): Promise<void> {
  const view = { kind: 'list' as const, tools: [tool], sharesPersonData: true };
  renderInTheme(<ToolsScreen entry={ENTRY} view={view} canMakeCourse={false} />);
  await actor.click(screen.getByRole('button', { name: 'Actions for Practice coach' }));
  await actor.click(screen.getByRole('menuitem', { name: 'Edit' }));
  await actor.clear(lines());
  await actor.paste(typed);
}

beforeEach(() => vi.mocked(changeToolAction).mockReset());
afterEach(cleanup);

describe('saving a tool that someone else saved meanwhile', () => {
  it('keeps a typed name for review before replacing a newer name', async () => {
    const now = { ...OPENED, name: 'Their name' };
    vi.mocked(changeToolAction)
      .mockResolvedValueOnce({ kind: 'meanwhile', now })
      .mockResolvedValue({ kind: 'changed' });
    await edit(HOME);
    const name = dialog().getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    await actor.clear(name);
    await actor.paste('My name');
    await save();
    expect((await dialog().findByRole('alert')).textContent).toContain(now.name);
    expect(name.value).toBe('My name');
    expect(sent()).toHaveLength(1);
    expect(sent()[0]?.[1]).toEqual({ name: 'My name', was: { name: OPENED.name } });
    await save();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()[1]?.[1]).toEqual({ name: 'My name', was: { name: now.name } });
  });

  it('keeps the typed content picker address and waits for confirmation after a conflict', async () => {
    vi.mocked(changeToolAction)
      .mockResolvedValueOnce({ kind: 'meanwhile', now: { ...OPENED, deepLinkUrl: PICKER } })
      .mockResolvedValue({ kind: 'changed' });
    await edit(HOME);
    await actor.click(picker());
    await actor.paste(NEXT_PICKER);
    await save();

    expect((await dialog().findByRole('alert')).textContent).toContain(PICKER);
    expect(picker().value).toBe(NEXT_PICKER);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]?.[1]).toEqual({ deepLinkUrl: NEXT_PICKER, was: { deepLinkUrl: null } });
    await save();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()[1]?.[1]).toEqual({ deepLinkUrl: NEXT_PICKER, was: { deepLinkUrl: PICKER } });
  });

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

  it.each([
    ['changing', NEXT_PICKER, NEXT_PICKER],
    ['clearing', '', null],
  ])(
    'keeps the content picker when %s it during a redirect conflict',
    async (_, typed, expected) => {
      vi.mocked(changeToolAction)
        .mockResolvedValueOnce({ kind: 'meanwhile', now: { ...THERE, deepLinkUrl: PICKER } })
        .mockResolvedValue({ kind: 'changed' });
      await edit(MINE, { ...OPENED, deepLinkUrl: PICKER });
      await actor.clear(picker());
      if (typed) {
        await actor.paste(typed);
      }

      await save();
      expect((await dialog().findByRole('alert')).textContent).toContain('redirect addresses');
      expect(picker().value).toBe(typed);
      await save();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(sent()[1]?.[1]).toEqual({
        deepLinkUrl: expected,
        redirectUris: [MINE],
        was: { deepLinkUrl: PICKER, redirectUris: [HOME, THEIRS] },
      });
    },
  );

  it('sends the latest content picker again when its own redirect save got no answer', async () => {
    vi.mocked(changeToolAction)
      .mockResolvedValueOnce({ kind: 'refused', reason: 'unreachable', requestId: null })
      .mockResolvedValueOnce({ kind: 'meanwhile', now: { ...OPENED, redirectUris: [MINE] } })
      .mockResolvedValue({ kind: 'changed' });
    await edit(MINE);
    await save();
    await dialog().findByRole('alert');
    await actor.click(picker());
    await actor.paste(NEXT_PICKER);
    await save();

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()).toHaveLength(3);
    expect(sent()[2]?.[1]).toEqual({ deepLinkUrl: NEXT_PICKER, was: { deepLinkUrl: null } });
  });

  it('does not retry over two addresses that look like one earlier comma-containing address', async () => {
    vi.mocked(changeToolAction)
      .mockResolvedValueOnce({ kind: 'refused', reason: 'unreachable', requestId: null })
      .mockResolvedValueOnce({ kind: 'meanwhile', now: aTool({ redirectUris: [HOME, THEIRS] }) })
      .mockResolvedValue({ kind: 'changed' });
    await edit(`${HOME},${THEIRS}`);
    await save();
    await dialog().findByRole('alert');

    await actor.clear(lines());
    await actor.paste(MINE);
    await save();

    const alert = await dialog().findByRole('alert');
    expect(alert.textContent).toContain(
      `The list of redirect addresses is now ${HOME}, ${THEIRS}.`,
    );
    expect(lines().value).toBe(MINE);
    expect(sent()).toHaveLength(2);
  });

  it('protects inputs while saving and lets the admin continue after a conflict', async () => {
    const response = Promise.withResolvers<Awaited<ReturnType<typeof changeToolAction>>>();
    vi.mocked(changeToolAction).mockReturnValueOnce(response.promise);
    await edit(MINE);
    await save();

    const name = dialog().getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    try {
      expect(sent()).toHaveLength(1);
      expect(name.matches(':disabled')).toBe(true);
    } finally {
      await act(async () => response.resolve({ kind: 'meanwhile', now: THERE }));
    }
    expect((await dialog().findByRole('alert')).textContent).toContain('redirect addresses');
    expect(name.matches(':disabled')).toBe(false);
    expect(lines().value).toBe(MINE);
  });

  it('preserves newly unreadable custom parameters when the admin saves again', async () => {
    const hidden = { note: 'one\ntwo' };
    vi.mocked(changeToolAction)
      .mockResolvedValueOnce({ kind: 'meanwhile', now: { ...THERE, custom: hidden } })
      .mockResolvedValue({ kind: 'changed' });
    await edit(MINE);
    const custom = dialog().getByRole('textbox', { name: 'Custom parameters' });
    await actor.click(custom);
    await actor.paste('note=mine');
    await save();
    await dialog().findByRole('alert');

    expect(dialog().queryByRole('textbox', { name: 'Custom parameters' })).toBeNull();
    expect(dialog().getByText(/set through the API.*are kept/)).toBeTruthy();
    await save();

    expect(sent()).toHaveLength(2);
    expect(sent()[1]?.[1]).toEqual({
      redirectUris: [MINE],
      was: { redirectUris: [HOME, THEIRS] },
    });
  });

  it('says that theirs could not be read', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'meanwhile', now: null });
    await edit(MINE);
    await save();
    expect((await dialog().findByRole('alert')).textContent).toContain(
      'Save again in a moment. What you typed stays here.',
    );
    expect(lines().value).toBe(MINE);
  });
});
