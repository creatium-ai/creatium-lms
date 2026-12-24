import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { signedInAs } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { listMyConnections } from '../../../_api/connections';
import { readCoachMemory } from '../../../_api/coach-memory';
import { loadMe } from '../../../_api/me';
import SettingsPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/coach-memory', () => ({ readCoachMemory: vi.fn() }));
vi.mock('../../../_api/connections', () => ({ listMyConnections: vi.fn() }));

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
  vi.mocked(readCoachMemory).mockResolvedValue(BROKEN);
});
afterEach(cleanup);

it('believes "connected" in the address only when it is true', async () => {
  answer([connection()]);
  await open({ connected: 'google_drive' });
  expect(screen.getByRole('status').textContent).toBe('');
  cleanup();
  answer([connected()]);
  await open({ connected: 'google_drive' });
  expect(screen.getByRole('status').textContent).toBe('Google Drive is connected.');
});

it('says so while an admin has not set up any', async () => {
  answer([]);
  await open();
  expect(screen.getByText('Your admin has not turned on any connectors yet.')).toBeTruthy();
});

it('shows the accounts, and nothing about AI assistants', async () => {
  answer([connection()]);
  await open();
  expect(screen.getByRole('button', { name: 'Connect Google Drive' })).toBeTruthy();
  expect(screen.queryByText(/MCP|Claude|ChatGPT/)).toBeNull();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
});

it('says why when the accounts cannot be read', async () => {
  vi.mocked(listMyConnections).mockResolvedValue(BROKEN);
  await open();
  expect(screen.queryByRole('heading', { name: 'Settings' })).toBeNull();
  expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
});

it('shows what coaches remember only where there is something to switch', async () => {
  answer([connection()]);
  const memory = () => screen.queryByRole('region', { name: 'What your coaches remember' });
  await open();
  expect(memory()).toBeNull();
  for (const available of [false, true]) {
    cleanup();
    vi.mocked(readCoachMemory).mockResolvedValue({ ok: true, data: { available, isOn: true } });
    await open();
    expect(memory() !== null).toBe(available);
  }
});
