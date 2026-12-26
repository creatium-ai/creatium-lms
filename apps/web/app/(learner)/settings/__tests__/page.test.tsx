import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { signedInAs } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { listMyConnections } from '../../../_api/connections';
import { loadMe } from '../../../_api/me';
import { deleteMyGoogle, readMySignIn } from '../../../_api/my-sign-in';
import { offersGoogle } from '../../../_auth/google';
import SettingsPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/my-sign-in', () => ({ readMySignIn: vi.fn(), deleteMyGoogle: vi.fn() }));
vi.mock('../../../_auth/google', () => ({ offersGoogle: vi.fn(async () => false) }));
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

it('shows only the person while the company has turned on no app', async () => {
  answer([]);
  await open();
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Your apps' })).toBeNull();
  expect(screen.queryByText(/connectors/)).toBeNull();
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

const MINE = { password: { set: true, canChange: true }, fresh: false };

it('shows a connected Google account, and disconnects it', async () => {
  answer([connection()]);
  vi.mocked(offersGoogle).mockResolvedValue(true);
  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...MINE, google: { since: '2026-01-05T10:00:00.000Z' } },
  });
  vi.mocked(deleteMyGoogle).mockResolvedValue({ ok: true, data: MINE });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
  expect(
    await screen.findByText(/“Continue with Google” reconnects your Google account/),
  ).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
  // The focus moves after the words are drawn, so it is waited for with them.
  await waitFor(() => expect(document.activeElement).toBe(screen.getByText('Not connected')));
});

it('says nothing about Google when no account is connected, or nobody could say', async () => {
  answer([connection()]);
  vi.mocked(offersGoogle).mockResolvedValue(true);
  for (const mine of [{ ok: true, data: MINE } as const, BROKEN]) {
    vi.mocked(readMySignIn).mockResolvedValue(mine);
    await open();
    expect(screen.queryByRole('region', { name: 'Sign-in' })).toBeNull();
    cleanup();
  }
});
