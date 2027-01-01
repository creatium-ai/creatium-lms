import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aTool, TOOL_ID } from '../../../../../../../test/outside-tools';
import { navigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import {
  addToolAction,
  changeToolAction,
  removeToolAction,
  testToolAction,
} from '../../_actions/actions';
import type { ToolsView } from '../../_state/load';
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

const TOO_LONG = 'This address is too long. Use one of up to 2,048 characters.';
const ENTRY: ShellEntry = {
  key: 'outside-tools',
  label: 'Outside tools',
  path: '/admin/settings/outside-tools',
  icon: 'gear',
  summary: 'What a course can open',
};
const show = (view: ToolsView, canMakeCourse = false) =>
  renderInTheme(<ToolsScreen entry={ENTRY} view={view} canMakeCourse={canMakeCourse} />);
const list = (tools: OutsideTool[] = [aTool()], sharesPersonData = true) =>
  show({ kind: 'list', tools, sharesPersonData });

/** An admin can't change a setting of the server, so its name helps nobody here. */
const SETTING_NAME = /[A-Z]+_[A-Z]+/;

const actor = userEvent.setup();
const dialog = () => within(screen.getByRole('dialog'));
const field = (name: string) => dialog().getByRole<HTMLInputElement>('textbox', { name });
const press = (name: string) => actor.click(dialog().getByRole('button', { name }));
async function choose(item: string): Promise<void> {
  await actor.click(screen.getByRole('button', { name: 'Actions for Practice coach' }));
  await actor.click(screen.getByRole('menuitem', { name: item }));
}
async function fill(): Promise<void> {
  await actor.click(screen.getByRole('button', { name: 'Add tool' }));
  await actor.type(field('Name'), 'Practice coach');
  await actor.type(field('Login address'), 'https://tool.example.org/login');
  await actor.type(field('Launch address'), 'https://tool.example.org/launch');
  await actor.type(field('Key address'), 'https://tool.example.org/jwks');
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  [addToolAction, changeToolAction, removeToolAction, testToolAction].forEach((action) =>
    vi.mocked(action).mockReset(),
  );
});
afterEach(cleanup);

describe('the page', () => {
  it('lists each tool with where it is and what it is told', () => {
    list([aTool({ allowedFields: ['roles', 'name'] })]);
    const row = within(screen.getByRole('list', { name: 'Outside tools' })).getByRole('listitem');
    expect(row.textContent).toContain('tool.example.org');
    expect(row.textContent).toContain("Gets the learner's name, role");
  });

  it('says when this server names nobody, whatever a tool is allowed', () => {
    list([aTool({ allowedFields: ['name'] })], false);
    expect(screen.getByRole('listitem').textContent).toContain('Is not told who the learner is');
    const notice = screen.getByText(/^This server sends nothing about people/);
    expect(notice.textContent).toContain('Whoever runs your server can change that.');
    expect(document.body.textContent).not.toMatch(SETTING_NAME);
  });

  it('says what is needed when there is none', () => {
    list([]);
    expect(screen.getByText('No outside tools yet')).toBeTruthy();
  });

  it('says whom to ask when outside tools are switched off', () => {
    show({ kind: 'off' });
    expect(screen.getByText('Whoever runs your server can switch them on.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(SETTING_NAME);
    expect(screen.queryByRole('button', { name: 'Add tool' })).toBeNull();
  });

  it('says why the tools could not be read', () => {
    show({ kind: 'problem', problem: { kind: 'error', requestId: 'req-7' } });
    expect(screen.getByText('req-7')).toBeTruthy();
  });
});

describe('adding a tool', () => {
  it('starts with nothing ticked, sends what was typed and then shows our addresses', async () => {
    vi.mocked(addToolAction).mockResolvedValue({ kind: 'added', tool: aTool() });
    list([]);
    await fill();
    for (const box of dialog().getAllByRole<HTMLInputElement>('checkbox')) {
      expect(box.checked).toBe(false);
    }
    await actor.click(dialog().getByRole('checkbox', { name: 'Role' }));
    await press('Add tool');
    expect(addToolAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Practice coach',
        allowedFields: ['roles'],
        addKey: expect.stringMatching(/^[\da-f-]{36}$/) as unknown,
      }),
    );
    expect(await screen.findByRole('dialog', { name: 'Practice coach is added' })).toBeTruthy();
    const addresses = dialog().getByRole('group', { name: 'Our addresses for Practice coach' });
    expect(document.activeElement).toBe(addresses);
    const { platform } = aTool();
    for (const value of Object.values(platform)) {
      expect(dialog().getByText(value)).toBeTruthy();
    }
    await press('Copy client ID');
    expect(await navigator.clipboard.readText()).toBe(platform.clientId);
    await press('Done');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getAllByText('The tool was added.').length).toBeGreaterThan(0);
  });

  it('points at the first field that is wrong, and asks the API for nothing', async () => {
    list([]);
    await actor.click(screen.getByRole('button', { name: 'Add tool' }));
    await press('Add tool');
    expect(dialog().getByText('Enter a name of at most 200 characters.')).toBeTruthy();
    expect(document.activeElement).toBe(field('Name'));
    expect(addToolAction).not.toHaveBeenCalled();
  });

  it('keeps all of a pasted address that is too long, says so and adds nothing', async () => {
    list([]);
    await fill();
    const pasted = `https://tool.example.org/${'a'.repeat(3000)}`;
    await actor.clear(field('Login address'));
    await actor.paste(pasted);
    await press('Add tool');
    expect(field('Login address').value).toBe(pasted);
    expect(dialog().getByText(TOO_LONG)).toBeTruthy();
    expect(addToolAction).not.toHaveBeenCalled();
  });

  it('shows what the API refused, and keeps what was typed', async () => {
    vi.mocked(addToolAction).mockResolvedValue({ kind: 'invalid', fields: ['loginUrl'] });
    list([]);
    await fill();
    await press('Add tool');
    expect(await dialog().findByText(/starting with https/)).toBeTruthy();
    expect(document.activeElement).toBe(field('Login address'));
    expect(field('Name').value).toBe('Practice coach');
  });

  it('says why it was not added', async () => {
    const no = { kind: 'refused', reason: 'not_allowed', requestId: null } as const;
    vi.mocked(addToolAction).mockResolvedValue(no);
    list([]);
    await fill();
    await press('Add tool');
    expect((await dialog().findByRole('alert')).textContent).toMatch(/not allowed/);
  });

  it('keeps what was typed when the page behind it is pressed', async () => {
    list([]);
    await actor.click(screen.getByRole('button', { name: 'Add tool' }));
    await actor.type(field('Name'), 'Coach');
    await actor.click(document.querySelector('[data-overlay-scrim]') as HTMLElement);
    expect(field('Name').value).toBe('Coach');
  });
});

describe('editing a tool', () => {
  it('does not give back a personal field that a colleague took away meanwhile', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'changed' });
    const { rerender } = list([aTool({ allowedFields: ['name', 'email'] })]);
    await choose('Edit');
    await actor.type(field('Name'), ' 2');
    const view: ToolsView = { kind: 'list', tools: [aTool()], sharesPersonData: true };
    rerender(<ToolsScreen entry={ENTRY} view={view} canMakeCourse={false} />);
    await press('Save');
    expect(vi.mocked(changeToolAction).mock.lastCall?.[1]).toEqual({ name: 'Practice coach 2' });
  });

  it('lets a tool read who is in a course, and email addresses only with a second tick', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'changed' });
    list();
    await choose('Edit');
    const tick = (name: string) => actor.click(dialog().getByRole('checkbox', { name }));
    expect(dialog().queryByRole('checkbox', { name: 'Email addresses too' })).toBeNull();
    await tick('Read who is in a course');
    await tick('Email addresses too');
    await press('Save');
    const sent = { roster: 'emails', was: { roster: 'off' } };
    expect(vi.mocked(changeToolAction).mock.lastCall?.[1]).toEqual(sent);
  });

  it.each([
    ['names', 'Reads the names in a course'],
    ['emails', 'Reads the names and email addresses in a course'],
  ] as const)('says in the list that a tool reads people (%s)', (roster, expected) => {
    list([aTool({ roster })]);
    expect(screen.getByText(expected)).toBeTruthy();
    cleanup();
    list([aTool({ roster })], false);
    expect(screen.queryByText(expected)).toBeNull();
  });

  it('says with a change of the personal fields what they were when it opened', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'changed' });
    list([aTool({ allowedFields: ['name', 'email'] })]);
    await choose('Edit');
    await actor.click(dialog().getByRole('checkbox', { name: 'Role' }));
    await press('Save');
    const sent = { allowedFields: ['name', 'email', 'roles'] };
    expect(changeToolAction).toHaveBeenCalledWith(TOOL_ID, sent, ['name', 'email']);
  });

  it('takes a personal field back that a save without an answer may have given', async () => {
    const lost = { kind: 'refused', reason: 'unreachable', requestId: null } as const;
    vi.mocked(changeToolAction).mockResolvedValue(lost);
    list();
    await choose('Edit');
    const email = dialog().getByRole('checkbox', { name: 'Email address' });
    await actor.click(email);
    await press('Save');
    expect(await dialog().findByRole('alert')).toBeTruthy();
    await actor.click(email);
    await press('Save');
    expect(changeToolAction).toHaveBeenLastCalledWith(TOOL_ID, { allowedFields: [] }, ['email']);
  });

  it('closes and sends nothing when nothing was changed', async () => {
    list();
    await choose('Edit');
    await press('Save');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(changeToolAction).not.toHaveBeenCalled();
  });

  it('keeps a pasted key, which is not shown', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'changed' });
    list([aTool({ keyUrl: null })]);
    await choose('Edit');
    expect(field('Public key').value).toBe('');
    expect(dialog().getByText(/^A key is saved, and is not shown again/)).toBeTruthy();
    await actor.click(dialog().getByRole('checkbox', { name: 'Name' }));
    await press('Save');
    expect(changeToolAction).toHaveBeenCalledWith(TOOL_ID, { allowedFields: ['name'] }, []);
    expect(vi.mocked(changeToolAction).mock.lastCall?.[1]).not.toHaveProperty('key');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getAllByText('The tool was changed.').length).toBeGreaterThan(0);
  });
});

describe('the custom parameters of a tool', () => {
  const box = () => field('Custom parameters');

  it('are sent as names and values', async () => {
    vi.mocked(addToolAction).mockResolvedValue({ kind: 'added', tool: aTool() });
    list([]);
    await fill();
    await actor.type(box(), 'level=beginner{Enter}courseId=7');
    await press('Add tool');
    expect(addToolAction).toHaveBeenCalledWith(
      expect.objectContaining({
        custom: { level: 'beginner', courseId: '7' },
        addKey: expect.stringMatching(/^[\da-f-]{36}$/) as unknown,
      }),
    );
  });

  it.each([
    ['level', 'Line 1 has no =. Write it like level=beginner.'],
    [
      'level=1{Enter}my-unit=3',
      'Line 2: a name can have letters from A to Z, digits and _, up to 64 in all.',
    ],
    ['level=1{Enter}level=2', 'Line 2 has a name that is there already.'],
  ])('are not sent when a line is wrong, which is named: %s', async (typed, said) => {
    list([]);
    await fill();
    await actor.type(box(), typed);
    await press('Add tool');
    expect(dialog().getByText(said)).toBeTruthy();
    expect(document.activeElement).toBe(box());
    expect(addToolAction).not.toHaveBeenCalled();
  });

  it('say that a value with a variable is sent as it is written', async () => {
    list([aTool({ custom: { level: 'one' } })]);
    await choose('Edit');
    const said = () => dialog().getByRole('status').textContent;
    expect(box().value).toBe('level=one');
    expect(said()).toBe('');
    await actor.type(box(), '{Enter}who=$Person.name.full');
    expect(said()).toMatch(/^A value that starts with \$ is sent as it is written/);
  });

  it('are kept, and not shown, when they do not fit on lines', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'changed' });
    list([aTool({ custom: { note: 'one\ntwo' } })]);
    await choose('Edit');
    expect(dialog().queryByRole('textbox', { name: 'Custom parameters' })).toBeNull();
    expect(dialog().getByText(/set through the API.*are kept/)).toBeTruthy();
    await actor.type(field('Name'), ' 2');
    await press('Save');
    expect(vi.mocked(changeToolAction).mock.lastCall?.[1]).not.toHaveProperty('custom');
  });
});

describe('testing a tool', () => {
  it('calls it only when asked, and says what each address did', async () => {
    const check = { login: 'answers', key: 'no_usable_key' } as const;
    vi.mocked(testToolAction).mockResolvedValue({ kind: 'tested', check });
    list();
    await choose('Test connection');
    expect(testToolAction).not.toHaveBeenCalled();
    await press('Test now');
    expect(testToolAction).toHaveBeenCalledWith(TOOL_ID);
    expect(await dialog().findByText('The login address answers.')).toBeTruthy();
    expect(dialog().getByText(/not with a key we can use.*results are refused/)).toBeTruthy();
    expect(dialog().getByRole('button', { name: 'Test again' })).toBeTruthy();
  });

  it('says when it was asked too often', async () => {
    const no = { kind: 'refused', reason: 'too_many', requestId: null } as const;
    vi.mocked(testToolAction).mockResolvedValue(no);
    list();
    await choose('Test connection');
    await press('Test now');
    expect((await dialog().findByRole('alert')).textContent).toMatch(/Wait a minute/);
  });
});

describe('making a course from a tool', () => {
  const open = () =>
    actor.click(screen.getByRole('button', { name: 'Actions for Practice coach' }));

  it('leads to the form with this tool chosen', async () => {
    show({ kind: 'list', tools: [aTool()], sharesPersonData: true }, true);
    await open();
    await actor.click(screen.getByRole('menuitem', { name: 'Add to library' }));
    expect(navigation.push).toHaveBeenCalledWith(`/admin/courses/library/tool?tool=${TOOL_ID}`);
  });

  it('is not offered to someone who may not make courses', async () => {
    list();
    await open();
    expect(screen.queryByRole('menuitem', { name: 'Add to library' })).toBeNull();
  });
});

describe('the rest of the menu', () => {
  it('shows our addresses again', async () => {
    list();
    await choose('Our addresses');
    expect(dialog().getByText(aTool().platform.tokenUrl)).toBeTruthy();
  });

  it('asks before it removes a tool, and says when a course still opens it', async () => {
    const no = { kind: 'refused', reason: 'in_use', requestId: null } as const;
    vi.mocked(removeToolAction).mockResolvedValue(no);
    list();
    await choose('Remove');
    expect(removeToolAction).not.toHaveBeenCalled();
    const asked = within(screen.getByRole('alertdialog', { name: 'Remove Practice coach?' }));
    await actor.click(asked.getByRole('button', { name: 'Remove tool' }));
    expect(removeToolAction).toHaveBeenCalledWith(TOOL_ID);
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /because a course or the library opens it/,
    );
  });
});

describe('adding a tool after an answer that was lost', () => {
  it('offers a new registration with the same details when the tool was removed', async () => {
    vi.mocked(addToolAction)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ kind: 'refused', reason: 'gone', requestId: null })
      .mockResolvedValue({ kind: 'added', tool: aTool() });
    list([]);
    await fill();
    await press('Add tool');
    await press('Add tool');

    expect(dialog().getByRole('alert').textContent).toMatch(/removed.*Add tool.*again/);
    expect(addToolAction).toHaveBeenCalledTimes(2);
    await press('Add tool');
    const [first, retry, fresh] = vi
      .mocked(addToolAction)
      .mock.calls.map(([body]) => body as { addKey: string });
    expect(retry).toEqual(first);
    expect(fresh?.addKey).toMatch(/^[\da-f-]{36}$/);
    expect(fresh?.addKey).not.toBe(first?.addKey);
    expect(fresh).toEqual({ ...first, addKey: fresh?.addKey });
  });

  it('sends it again under the same key', async () => {
    vi.mocked(addToolAction)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ kind: 'added', tool: aTool() });
    list([]);
    await fill();
    await press('Add tool');
    await press('Add tool');

    const keys = vi
      .mocked(addToolAction)
      .mock.calls.map(([body]) => (body as { addKey?: string }).addKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[\da-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });
});
