import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Controls } from '../Controls';
import { saveMcp } from '../actions';
vi.mock('../actions', () => ({ saveMcp: vi.fn() }));
const initial = {
  enabled: true,
  chatgpt: true,
  claude: false,
  version: 4,
  serverEnabled: true,
  url: 'https://example.org/mcp',
};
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
it('blocks all edits and URL copying when MCP is disabled on the server', () => {
  renderInTheme(<Controls settings={{ ...initial, serverEnabled: false, url: null }} />);
  for (const button of screen.getAllByRole('switch')) {
    expect(button.hasAttribute('disabled')).toBe(true);
  }
  expect(screen.queryByText('Connection link')).toBeNull();
});
// A blocked switch cannot be focused or hovered on a phone, so the card has to say why.
const reasonOf = (name: string) =>
  document.getElementById(toggle(name).getAttribute('aria-describedby') ?? '')?.textContent;
it.each([
  [
    'the server has MCP off',
    { serverEnabled: false, url: null },
    'Turned off on this server. Ask the person who runs it.',
  ],
  ['all assistants are off', { enabled: false }, 'Turn this on to use ChatGPT or Claude.'],
])('says on each tool why its switch is blocked when %s', (_when, changed, reason) => {
  renderInTheme(<Controls settings={{ ...initial, ...changed }} />);
  for (const name of ['ChatGPT', 'Claude']) {
    expect(toggle(name).hasAttribute('disabled')).toBe(true);
    expect(reasonOf(name)).toBe(reason);
  }
});
it('gives no reason on a tool an admin can switch', () => {
  renderInTheme(<Controls settings={initial} />);
  for (const name of ['ChatGPT', 'Claude']) {
    expect(reasonOf(name)).toBeUndefined();
  }
  expect(screen.queryByText(/Turned off on this server|Turn this on/)).toBeNull();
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
    version: 4,
  });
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
it('keeps the link in a closed row that opens to copy it', () => {
  renderInTheme(<Controls settings={initial} />);
  const row = screen.getByRole('button', { name: 'Connection link' });
  expect(row.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  fireEvent.click(row);
  expect(row.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
});
it('says beside the link that assistants cannot change anything', () => {
  renderInTheme(<Controls settings={initial} />);
  expect(screen.getByText(/can read their learning, never change it/)).toBeTruthy();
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
it('shows a version conflict without showing unsaved access', async () => {
  vi.mocked(saveMcp).mockResolvedValue({ kind: 'conflict' });
  renderInTheme(<Controls settings={initial} />);
  change('Claude');
  await screen.findByText(/another admin/i);
  expect(toggle('Claude').getAttribute('aria-checked')).toBe('false');
});
