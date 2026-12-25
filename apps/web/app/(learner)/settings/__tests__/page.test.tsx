import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { signedInAs } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { readCalendarLink } from '../../../_api/calendar-link';
import { listMyConnections } from '../../../_api/connections';
import { loadMe } from '../../../_api/me';
import SettingsPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/connections', () => ({ listMyConnections: vi.fn() }));
vi.mock('../../../_api/calendar-link', () => ({ readCalendarLink: vi.fn() }));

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

const appsStatus = () =>
  within(screen.getByRole('region', { name: 'Your apps' })).getByRole('status').textContent;

beforeEach(() => {
  resetNavigation('/settings');
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  vi.mocked(readCalendarLink).mockResolvedValue({ ok: true, data: { since: null } });
});
afterEach(cleanup);

it('believes "connected" in the address only when it is true', async () => {
  answer([connection()]);
  await open({ connected: 'google_drive' });
  expect(appsStatus()).toBe('');
  cleanup();
  answer([connected()]);
  await open({ connected: 'google_drive' });
  expect(appsStatus()).toBe('Google Drive is connected.');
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

it('offers the due dates for a calendar app', async () => {
  answer([]);
  await open();
  const card = screen.getByRole('region', { name: 'Due dates in your calendar' });
  expect(within(card).getByRole('button', { name: 'Make a link' })).toBeTruthy();
});

it('offers nothing for a calendar that the API does not know yet', async () => {
  answer([]);
  vi.mocked(readCalendarLink).mockResolvedValue({ ok: true, data: undefined });
  await open();
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  expect(screen.queryByText(/calendar/)).toBeNull();
});

it('says why when the calendar link cannot be read', async () => {
  answer([]);
  vi.mocked(readCalendarLink).mockResolvedValue(BROKEN);
  await open();
  expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
});
