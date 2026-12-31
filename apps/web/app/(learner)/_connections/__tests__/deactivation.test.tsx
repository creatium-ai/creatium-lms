import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { takeStateFocus } from '../../../admin/_ui/state-focus';
import { disconnect, letCoachesUse, startSignIn } from '../../_client/learner-api';
import { leaveTo } from '../../_client/leave';
import { readConnectors } from '../../_client/my-settings';
import { Settings as AtlasSettings } from '../../_themes/atlas/Settings';
import { Settings } from '../../_themes/paper/Settings';
import { connectorOf } from '../connection-copy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({
  disconnect: vi.fn(),
  letCoachesUse: vi.fn(),
  startSignIn: vi.fn(),
}));
vi.mock('../../_client/leave', () => ({ leaveTo: vi.fn() }));
vi.mock('../../_client/my-settings', () => ({ readConnectors: vi.fn() }));

const refusal = (code: string, status: number) => ({
  ok: false as const,
  failure: { code, status, requestId: null },
});
const TURNED_OFF = 'Your account is turned off';
const CONNECT = 'Connect Google Drive';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.clearAllMocks();
  resetNavigation('/settings');
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  takeStateFocus();
});

it('refreshes Settings when connecting is refused because the account was turned off', async () => {
  vi.mocked(startSignIn).mockResolvedValueOnce(refusal('deactivated', 403));
  renderInTheme(<Settings connectors={[connectorOf(connection())]} />);
  press('Google Drive');
  press(CONNECT);
  expect(await screen.findByText(TURNED_OFF)).toBeTruthy();
  expect(navigation.refresh).toHaveBeenCalledOnce();
  expect(takeStateFocus()).toBe(true);
  expect(screen.queryByRole('button', { name: CONNECT })).toBeNull();
  expect(startSignIn).toHaveBeenCalledOnce();
  expect(leaveTo).not.toHaveBeenCalled();
});

it('closes and refreshes instead of retrying a refused disconnect after deactivation', async () => {
  vi.mocked(disconnect).mockResolvedValueOnce(refusal('deactivated', 403));
  renderInTheme(<Settings connectors={[connectorOf(connected())]} />);
  press('Google Drive');
  press('Disconnect Google Drive');
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }),
  );
  expect(await screen.findByText(TURNED_OFF)).toBeTruthy();
  expect(navigation.refresh).toHaveBeenCalledOnce();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Disconnect Google Drive' })).toBeNull();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(readConnectors).not.toHaveBeenCalled();
});

it.each([
  ['forbidden', 403],
  ['unreachable', 503],
  ['deactivated', 500],
])('keeps the connect action on a %s without refreshing the page', async (code, status) => {
  vi.mocked(startSignIn).mockResolvedValueOnce(refusal(code, status));
  renderInTheme(<Settings connectors={[connectorOf(connection())]} />);
  press('Google Drive');
  press(CONNECT);
  await screen.findByText('Google Drive could not be opened. Try again.');
  expect(navigation.refresh).not.toHaveBeenCalled();
  expect(screen.queryByText(TURNED_OFF)).toBeNull();
  expect(screen.getByRole('button', { name: CONNECT })).toBeTruthy();
});

it('hides the Atlas sharing switch and asks for the account state once', async () => {
  vi.mocked(letCoachesUse).mockResolvedValueOnce(refusal('deactivated', 403));
  renderInTheme(<AtlasSettings connectors={[connectorOf(connected({ coachesMayUse: true }))]} />);
  press('Google Drive');
  fireEvent.click(screen.getByRole('switch'));
  expect(await screen.findByText(TURNED_OFF)).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(letCoachesUse).toHaveBeenCalledExactlyOnceWith('google_drive', false);
  expect(navigation.refresh).toHaveBeenCalledOnce();
});

it('does not add a Back refresh after an earlier connector write succeeded', async () => {
  vi.mocked(letCoachesUse).mockResolvedValueOnce({ ok: true, data: null });
  vi.mocked(readConnectors).mockResolvedValueOnce({
    ok: true,
    data: { items: [connected({ coachesMayUse: false })] },
  });
  vi.mocked(disconnect).mockResolvedValueOnce(refusal('deactivated', 403));
  renderInTheme(<AtlasSettings connectors={[connectorOf(connected({ coachesMayUse: true }))]} />);
  press('Google Drive');
  fireEvent.click(screen.getByRole('switch'));
  await screen.findByText('Coaches and roleplays no longer use Google Drive.');
  expect(navigation.refresh).not.toHaveBeenCalled();
  press('Disconnect Google Drive');
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }),
  );
  expect(await screen.findByText(TURNED_OFF)).toBeTruthy();
  expect(navigation.refresh).toHaveBeenCalledOnce();
});

it('does not refresh another page for a connector answer received after leaving Settings', async () => {
  let finish: (answer: ReturnType<typeof refusal>) => void = () => undefined;
  vi.mocked(startSignIn).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const { unmount } = renderInTheme(<Settings connectors={[connectorOf(connection())]} />);
  press('Google Drive');
  press(CONNECT);
  expect(startSignIn).toHaveBeenCalledOnce();
  unmount();
  await act(async () => finish(refusal('deactivated', 403)));
  expect(navigation.refresh).not.toHaveBeenCalled();
  expect(takeStateFocus()).toBe(false);
});
