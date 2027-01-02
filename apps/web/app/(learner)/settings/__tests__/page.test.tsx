import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { signedInAs } from '../../../../test/me';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { readCalendarLink } from '../../../_api/calendar-link';
import { listMyConnections } from '../../../_api/connections';
import { readCoachMemory } from '../../../_api/coach-memory';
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
vi.mock('../../../_api/coach-memory', () => ({ readCoachMemory: vi.fn() }));
vi.mock('../../../_api/connections', () => ({ listMyConnections: vi.fn() }));
vi.mock('../../../_prior-learning/mine', () => ({ loadMyPriorLearning: vi.fn() }));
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
  vi.mocked(readCoachMemory).mockResolvedValue(BROKEN);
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

it('has what is of the account first, then the calendar', async () => {
  answer([]);
  vi.mocked(offersGoogle).mockResolvedValue(true);
  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...MINE, google: { since: '2026-01-05T10:00:00.000Z' } },
  });
  await open();
  const names = screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'));
  expect(names.slice(-2)).toEqual(['Sign-in', 'Due dates in your calendar']);
});

it('offers nothing for a calendar that the API does not know yet', async () => {
  answer([]);
  vi.mocked(readCalendarLink).mockResolvedValue({ ok: true, data: undefined });
  await open();
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  expect(screen.queryByText(/calendar/)).toBeNull();
});

it('keeps the page when only the calendar link cannot be read, and its card says so', async () => {
  answer([connection()]);
  vi.mocked(readCalendarLink).mockResolvedValue(BROKEN);
  await open();
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Connect Google Drive' })).toBeTruthy();
  const card = within(screen.getByRole('region', { name: 'Due dates in your calendar' }));
  expect(card.getByRole('alert').textContent).toBe('Your calendar link could not be loaded.');
  expect(card.getByRole('button', { name: 'Try again' })).toBeTruthy();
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

it('shows the memory switch only when available', async () => {
  answer([connection()]);
  const memory = () =>
    screen.queryByRole('region', { name: 'What coaches and roleplays remember' });
  await open();
  expect(memory()).toBeNull();
  for (const available of [false, true]) {
    cleanup();
    vi.mocked(readCoachMemory).mockResolvedValue({ ok: true, data: { available, isOn: true } });
    await open();
    expect(memory() !== null).toBe(available);
  }
});

it('still offers to delete saved notes while company memory is off', async () => {
  answer([]);
  vi.mocked(readCoachMemory).mockResolvedValue({
    ok: true,
    data: { available: false, isOn: true, hasNotes: true },
  });
  await open();
  expect(screen.getByRole('button', { name: 'Delete notes' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Turn (on|off)/ })).toBeNull();
});

it('leaves a Google disconnect unconfirmed until the settings are read again', async () => {
  answer([connection()]);
  vi.mocked(offersGoogle).mockResolvedValue(true);
  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...MINE, google: { since: '2026-01-05T10:00:00.000Z' } },
  });
  vi.mocked(deleteMyGoogle).mockRejectedValueOnce(new Error('Lost response'));
  const { unmount } = await open();
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
  expect(
    await screen.findByText(/could not confirm whether Google was disconnected/i),
  ).toBeTruthy();
  const card = within(screen.getByRole('region', { name: 'Sign-in' }));
  expect(card.queryByText('Connected')).toBeNull();
  expect(navigation.refresh).not.toHaveBeenCalled();
  unmount();
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
});

it('discards an open confirmation when a new Google link replaces the old one', async () => {
  answer([]);
  vi.mocked(offersGoogle).mockResolvedValue(true);
  vi.mocked(deleteMyGoogle).mockReset();
  const google = (since: string) => ({ ok: true as const, data: { ...MINE, google: { since } } });
  vi.mocked(readMySignIn).mockResolvedValueOnce(google('2026-01-05T10:00:00.000Z'));
  const { rerender } = await open();
  await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
  expect(await screen.findByRole('alertdialog')).toBeTruthy();

  vi.mocked(readMySignIn).mockResolvedValueOnce(google('2026-01-06T10:00:00.000Z'));
  rerender(await SettingsPage({ searchParams: Promise.resolve({}) }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(deleteMyGoogle).not.toHaveBeenCalled();
  expect(screen.getByText('Connected')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
  expect(await screen.findByRole('alertdialog')).toBeTruthy();
});

it('keeps an uncertain disconnect after Escape, then shows only a confirmed result', async () => {
  answer([]);
  vi.mocked(offersGoogle).mockResolvedValue(true);
  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...MINE, google: { since: '2026-01-05T10:00:00.000Z' } },
  });
  vi.mocked(deleteMyGoogle)
    .mockReset()
    .mockRejectedValueOnce(new Error('Lost response'))
    .mockResolvedValueOnce({ ok: true, data: MINE });
  const { rerender } = await open();
  const card = within(screen.getByRole('region', { name: 'Sign-in' }));
  const retry = card.getByRole('button', { name: 'Disconnect Google' });
  const words = /could not confirm whether Google was disconnected/i;

  await userEvent.click(retry);
  await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
  await card.findByText(words);
  await userEvent.click(retry);
  await userEvent.keyboard('{Escape}');
  expect(card.getByText(words)).toBeTruthy();
  expect(card.queryByText('Connected')).toBeNull();
  expect(deleteMyGoogle).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(document.activeElement).toBe(retry));

  await userEvent.click(retry);
  await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
  expect(document.activeElement).toBe(await card.findByText('Not connected'));
  expect(deleteMyGoogle).toHaveBeenCalledTimes(2);

  vi.mocked(readMySignIn).mockResolvedValueOnce({ ok: true, data: MINE });
  rerender(await SettingsPage({ searchParams: Promise.resolve({}) }));
  expect(card.getByText('Not connected')).toBeTruthy();
  rerender(await SettingsPage({ searchParams: Promise.resolve({}) }));
  expect(card.getByText('Connected')).toBeTruthy();
});
