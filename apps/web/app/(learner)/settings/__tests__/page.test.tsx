import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { signedInAs } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { listMyConnections } from '../../../_api/connections';
import { readMcpConnection } from '../../../_api/mcp-connection';
import { loadMe } from '../../../_api/me';
import SettingsPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/connections', () => ({ listMyConnections: vi.fn() }));
vi.mock('../../../_api/mcp-connection', () => ({ readMcpConnection: vi.fn() }));

const BROKEN = {
  ok: false,
  failure: { code: 'internal', status: 500, requestId: null },
} as const;

const open = async (query: Record<string, string> = {}) =>
  renderInTheme(await SettingsPage({ searchParams: Promise.resolve(query) }));
const answer = (items: Parameters<typeof connection>[0][]) =>
  vi.mocked(listMyConnections).mockResolvedValue({
    ok: true,
    data: { items: items.map((item) => connection(item)) },
  });

beforeEach(() => {
  resetNavigation('/settings');
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  vi.mocked(readMcpConnection).mockResolvedValue({
    ok: true,
    data: { enabled: false, url: null, providers: [] },
  });
});
afterEach(cleanup);

it('believes "connected" in the address only when it is true', async () => {
  answer([connection()]);
  await open({ connected: 'google_drive' });
  expect(screen.getByRole('button', { name: 'Your apps' }).getAttribute('aria-expanded')).toBe(
    'false',
  );
  cleanup();
  answer([connected()]);
  await open({ connected: 'google_drive' });
  expect(screen.getByRole('button', { name: 'Your apps' }).getAttribute('aria-expanded')).toBe(
    'true',
  );
  expect(screen.getByText('Google Drive is connected.')).toBeTruthy();
});

it('shows only the person while the company has turned on no app', async () => {
  answer([]);
  await open();
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Your apps' })).toBeNull();
  expect(screen.queryByText(/connectors/)).toBeNull();
});

it('keeps accounts available if the MCP policy cannot be read', async () => {
  vi.mocked(readMcpConnection).mockResolvedValue(BROKEN);
  answer([connection()]);
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Your apps' }));
  expect(screen.getByRole('button', { name: 'Connect Google Drive' })).toBeTruthy();
  expect(screen.queryByText(/MCP|Claude|ChatGPT/)).toBeNull();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
});

it('offers only the permitted assistant even without apps', async () => {
  const url = 'https://learn.example.org/mcp';
  vi.mocked(readMcpConnection).mockResolvedValue({
    ok: true,
    data: { enabled: true, url, providers: ['chatgpt'] },
  });
  answer([]);
  await open();
  expect(screen.queryByRole('button', { name: 'Your apps' })).toBeNull();
  const toggle = screen.getByRole('button', { name: 'MCP connections' });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(screen.getByText(url)).toBeTruthy();
  expect(screen.getAllByText(/ChatGPT/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/Claude/)).toBeNull();
});

it('says why when the accounts cannot be read', async () => {
  vi.mocked(listMyConnections).mockResolvedValue(BROKEN);
  await open();
  expect(screen.queryByRole('heading', { name: 'Settings' })).toBeNull();
  expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
});
