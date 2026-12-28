import { McpToolGroup } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Controls } from '../Controls';
import { saveMcp } from '../actions';
import { reloadPage } from '../../../../../_lms/leave';
vi.mock('../actions', () => ({ saveMcp: vi.fn() }));
vi.mock('../../../../../_lms/leave', () => ({ reloadPage: vi.fn() }));
const initial = {
  enabled: true,
  chatgpt: true,
  claude: false,
  write: false,
  version: 4,
  serverEnabled: true,
  serverWrites: true,
  serverEdits: true,
  url: 'https://example.org/mcp',
};
const WRITE = 'Create and change draft courses';
const toggle = (name: string) => screen.getByRole('switch', { name });
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function change(name: string) {
  fireEvent.click(toggle(name));
  const dialog = screen.getByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: /^Turn (off|on)$/ }));
}
it('says who can turn assistants on, and shows no switch that cannot be used, while the server has them off', () => {
  renderInTheme(<Controls settings={{ ...initial, serverEnabled: false, url: null }} />);
  expect(screen.getByText('Assistants are off on this server')).toBeTruthy();
  expect(screen.getByText(/Ask the person who runs it to turn them on/)).toBeTruthy();
  expect(screen.queryAllByRole('switch')).toEqual([]);
  expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
});
it('says so too when the answer to a change tells that the server has them off now', async () => {
  vi.mocked(saveMcp).mockResolvedValue({
    kind: 'saved',
    settings: { ...initial, serverEnabled: false, url: null, version: 5 },
  });
  renderInTheme(<Controls settings={initial} />);
  change('Claude');
  await screen.findByText('Assistants are off on this server');
  expect(screen.queryAllByRole('switch', { hidden: true })).toEqual([]);
});
// A blocked switch cannot be focused or hovered on a phone, so the card has to say why.
const reasonOf = (name: string) =>
  document.getElementById(toggle(name).getAttribute('aria-describedby') ?? '')?.textContent;
it('says on each tool why its switch is blocked when all assistants are off', () => {
  renderInTheme(<Controls settings={{ ...initial, enabled: false }} />);
  for (const name of ['ChatGPT', 'Claude']) {
    expect(toggle(name).hasAttribute('disabled')).toBe(true);
    expect(reasonOf(name)).toBe('Turn this on to use ChatGPT or Claude.');
  }
});
it('gives no reason on a tool an admin can switch', () => {
  renderInTheme(<Controls settings={initial} />);
  for (const name of ['ChatGPT', 'Claude']) {
    expect(reasonOf(name)).toBeUndefined();
  }
  expect(screen.queryByText(/off on this server|Turn this on/)).toBeNull();
});
it('preserves both preferences and sends the current version when pausing access', async () => {
  vi.mocked(saveMcp).mockResolvedValue({
    kind: 'saved',
    settings: { ...initial, enabled: false, version: 5 },
  });
  renderInTheme(<Controls settings={initial} />);
  change('Assistants');
  await waitFor(() => expect(toggle('ChatGPT').hasAttribute('disabled')).toBe(true));
  expect(saveMcp).toHaveBeenCalledWith({
    enabled: false,
    chatgpt: true,
    claude: false,
    write: false,
    version: 4,
  });
});
it('lets assistants create and change drafts only after an admin confirms what that means', async () => {
  vi.mocked(saveMcp).mockResolvedValue({
    kind: 'saved',
    settings: { ...initial, write: true, version: 5 },
  });
  renderInTheme(<Controls settings={initial} />);
  expect(toggle(WRITE).getAttribute('aria-checked')).toBe('false');
  expect(screen.getByText(/Includes drafts by other people who make courses/)).toBeTruthy();
  fireEvent.click(toggle(WRITE));
  const dialog = screen.getByRole('alertdialog');
  expect(dialog.textContent).toContain('Turn on creating and changing draft courses?');
  expect(dialog.textContent).toContain('change one that is not published');
  expect(dialog.textContent).toContain('A person still publishes it');
  expect(saveMcp).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Turn on' }));
  await waitFor(() => expect(toggle(WRITE).getAttribute('aria-checked')).toBe('true'));
  expect(vi.mocked(saveMcp).mock.calls[0]?.[0]).toMatchObject({ write: true, version: 4 });
});
it.each([false, undefined])(
  'speaks of new drafts only where the server changes none (%s)',
  (serverEdits) => {
    renderInTheme(<Controls settings={{ ...initial, serverEdits }} />);
    expect(screen.queryByRole('switch', { name: WRITE })).toBeNull();
    expect(screen.queryByText(/drafts by other people/)).toBeNull();
    fireEvent.click(toggle('Create drafts'));
    const { textContent } = screen.getByRole('alertdialog');
    expect(textContent).toContain('Turn on creating drafts?');
    expect(textContent).toContain('can ask an assistant to start a draft.');
    expect(textContent).not.toMatch(/chang(e|ing) (one|draft)/);
  },
);
it('says why drafts cannot be turned on where the server does not allow writing', () => {
  renderInTheme(<Controls settings={{ ...initial, write: true, serverWrites: false }} />);
  expect(toggle(WRITE).hasAttribute('disabled')).toBe(true);
  expect(toggle(WRITE).getAttribute('aria-checked')).toBe('false');
  expect(reasonOf(WRITE)).toBe('Not set up on this server. Ask the person who runs it.');
});
it.each([
  [true, false, 'ChatGPT'],
  [false, true, 'Claude'],
  [true, true, 'ChatGPT and Claude'],
  [false, false, 'Neither'],
] as const)(
  'previews restored access for ChatGPT=%s and Claude=%s',
  (chatgpt, claude, expected) => {
    renderInTheme(<Controls settings={{ ...initial, enabled: false, chatgpt, claude }} />);
    fireEvent.click(toggle('Assistants'));
    expect(screen.getByRole('alertdialog').textContent).toContain(expected + ' will regain access');
  },
);
it('has the link open, with the steps for the assistants that are on', () => {
  renderInTheme(<Controls settings={initial} />);
  expect(screen.getByRole('heading', { name: 'Connect ChatGPT' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  expect(screen.getByText('Sign in')).toBeTruthy();
});
it('suggests no question while every group is off', () => {
  const groups = McpToolGroup.options.map((id) => ({ id, tools: [], on: false }));
  renderInTheme(<Controls settings={{ ...initial, groups }} />);
  expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  expect(screen.queryByText(/“/)).toBeNull();
});
it('suggests a question for the groups that are on', () => {
  const groups = [
    { id: 'learning' as const, tools: [], on: true },
    { id: 'courses' as const, tools: [], on: true },
    { id: 'progress' as const, tools: [], on: false },
  ];
  renderInTheme(<Controls settings={{ ...initial, groups }} />);
  expect(screen.getByText('“Which courses are still drafts?”')).toBeTruthy();
});
it('has no link while neither assistant is on, as nobody can connect one', () => {
  renderInTheme(<Controls settings={{ ...initial, chatgpt: false }} />);
  expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
});
it.each(['refused', 'conflict', 'failed'] as const)('hides a stale URL after %s', async (kind) => {
  vi.mocked(saveMcp).mockResolvedValue({ kind });
  renderInTheme(<Controls settings={initial} />);
  expect(screen.getByText(initial.url)).toBeTruthy();
  change('Claude');
  await screen.findByText('Reload');
  expect(screen.queryByText(initial.url)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Copy link', hidden: true })).toBeNull();
});
it('offers to load the page again when a change is not confirmed', async () => {
  vi.mocked(saveMcp).mockResolvedValue({ kind: 'failed' });
  renderInTheme(<Controls settings={initial} />);
  change('Claude');
  fireEvent.click(await screen.findByRole('button', { name: 'Reload' }));
  expect(screen.getByRole('alert').textContent).toContain('We could not confirm the change.');
  expect(reloadPage).toHaveBeenCalledOnce();
});
it('shows a version conflict without showing unsaved access', async () => {
  vi.mocked(saveMcp).mockResolvedValue({ kind: 'conflict' });
  renderInTheme(<Controls settings={initial} />);
  change('Claude');
  await screen.findByText(/another admin/i);
  expect(toggle('Claude').getAttribute('aria-checked')).toBe('false');
});
it('shows no switch for drafts where the API is older than it', () => {
  const { write: _write, serverWrites: _serverWrites, serverEdits: _edits, ...older } = initial;
  renderInTheme(<Controls settings={older} />);
  expect(screen.queryByRole('switch', { name: /draft/i })).toBeNull();
});
it('keeps drafts off, and says why, while all assistants are off', () => {
  renderInTheme(<Controls settings={{ ...initial, enabled: false, write: true }} />);
  expect(toggle(WRITE).hasAttribute('disabled')).toBe(true);
  expect(toggle(WRITE).getAttribute('aria-checked')).toBe('false');
  expect(reasonOf(WRITE)).toBe('Turn on assistants first.');
});
