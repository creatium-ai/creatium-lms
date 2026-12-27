import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { COACHES_NOTICE, type ConnectorState } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { UNSURE_MESSAGE } from '../../../_ui/lost-answer';
import { disconnect, letCoachesUse, startSignIn } from '../../_client/learner-api';
import { leaveTo } from '../../_client/leave';
import { readConnectors } from '../../_client/my-settings';
import { THEMES } from '../../_themes';
import { leaveFor } from '../away';
import { COACHES_LINE, connectorOf } from '../connection-copy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({
  startSignIn: vi.fn(),
  disconnect: vi.fn(),
  letCoachesUse: vi.fn(),
}));
vi.mock('../../_client/leave', () => ({ leaveTo: vi.fn() }));
vi.mock('../../_client/my-settings', () => ({ readConnectors: vi.fn() }));

const CONNECT = 'Connect Google Drive';
const DISCONNECT = 'Disconnect Google Drive';
const URL_ = 'https://accounts.example.test/sign-in';
const button = (name: string) => screen.getByRole('button', { name });
const failure = (code: string) => ({
  ok: false as const,
  failure: { code, status: 500, requestId: null },
});
const stored = (...items: ConnectorState[]) =>
  vi.mocked(readConnectors).mockResolvedValue({ ok: true, data: { items } });
const cannotLook = () => vi.mocked(readConnectors).mockResolvedValue(failure('offline'));
const confirm = () =>
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }),
  );

beforeEach(() => {
  resetNavigation('/settings');
  vi.mocked(startSignIn).mockReset();
  vi.mocked(disconnect).mockReset();
  vi.mocked(letCoachesUse).mockReset();
  vi.mocked(leaveTo).mockReset();
  vi.mocked(readConnectors).mockReset();
  cannotLook();
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Any theme added to THEMES has to pass these too.
describe.each(THEMES)('Settings in $name', ({ Settings }) => {
  const show = (item: ConnectorState, justConnected?: string) =>
    renderInTheme(<Settings connectors={[connectorOf(item)]} justConnected={justConnected} />);

  it('keeps what is read behind an arrow, and shows all of it on a press', () => {
    show(connected());
    const more = button('Google Drive');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/never what is in them|names kept/)).toBeNull();
    expect(screen.queryByText('Connected')).toBeNull();
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/never what is in them/)).toBeTruthy();
    expect(screen.getByText(/42 names kept/)).toBeTruthy();
    fireEvent.click(more);
    expect(screen.queryByText(/never what is in them|names kept/)).toBeNull();
  });

  it('says once that an account was just connected: the address does not repeat it', () => {
    window.history.replaceState(null, '', '/settings?connected=google_drive');
    const { rerender } = show(connected(), 'Google Drive');
    expect(window.location.pathname + window.location.search).toBe('/settings');
    // The page reads itself again while a first read is running, by its new address.
    rerender(<Settings connectors={[connectorOf(connected())]} />);
    expect(screen.getByText('Google Drive is connected.').getAttribute('role')).toBe('status');
  });

  it('says what is read, and sends the browser to the provider', async () => {
    vi.mocked(startSignIn).mockResolvedValue({ ok: true, data: { url: URL_ } });
    show(connection());
    fireEvent.click(button('Google Drive'));
    expect(screen.getByText(/never what is in them/)).toBeTruthy();
    fireEvent.click(button(CONNECT));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(URL_));
    expect(startSignIn).toHaveBeenCalledWith('google_drive', COACHES_NOTICE);
    // The browser is on its way, so another press must not start a second sign-in.
    fireEvent.click(button(CONNECT));
    expect(startSignIn).toHaveBeenCalledTimes(1);
  });

  it('says so when it does not work, and can be tried again', async () => {
    vi.mocked(startSignIn).mockResolvedValue(failure('internal'));
    show(connection());
    fireEvent.click(button(CONNECT));
    expect((await screen.findByText(/could not be opened/)).getAttribute('role')).toBe('alert');
    expect(leaveTo).not.toHaveBeenCalled();
    fireEvent.click(button(CONNECT));
    await waitFor(() => expect(startSignIn).toHaveBeenCalledTimes(2));
  });

  it('asks for the page again when the sign-in to the app has ended', async () => {
    vi.mocked(startSignIn).mockResolvedValue(failure('unauthenticated'));
    show(connection());
    fireEvent.click(button(CONNECT));
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
  });

  it('says which account was just connected', () => {
    show(connected(), 'Google Drive');
    expect(screen.getByText('Google Drive is connected.').getAttribute('role')).toBe('status');
  });

  it.each<[ConnectorState['status'], ConnectorState['problem'], string, RegExp]>([
    ['connected', null, 'Connected', /42 names kept/],
    ['syncing', null, 'Reading', /The first read takes a minute or two/],
    ['failed', 'unavailable', 'Not up to date', /It is tried again by itself/],
    ['failed', 'app_refused', 'Not up to date', /not set up correctly here/],
    ['needs_reconnecting', 'key_refused', 'Needs you', /no longer lets this app in/],
  ])('says what %s (%s) means, and can disconnect', (status, problem, state, text) => {
    show(connected({ status, problem }));
    // What needs the person shows at once. That all is well does not have to.
    expect(screen.queryByText(state) === null).toBe(state === 'Connected');
    fireEvent.click(button('Google Drive'));
    expect(screen.getByText(state)).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(button(DISCONNECT)).toBeTruthy();
  });

  it('can connect again when it needs the person', async () => {
    vi.mocked(startSignIn).mockResolvedValue({ ok: true, data: { url: URL_ } });
    show(connected({ status: 'needs_reconnecting' }));
    fireEvent.click(button('Connect again to Google Drive'));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(URL_));
    // The line about coaches is not on the page, so this is no yes to it.
    expect(screen.queryByText(COACHES_LINE)).toBeNull();
    expect(startSignIn).toHaveBeenCalledWith('google_drive', undefined);
  });

  it('looks while the first read runs, without drawing the page anew, for two minutes', async () => {
    vi.useFakeTimers();
    stored(connected({ status: 'syncing' }));
    show(connected({ status: 'syncing' }));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(readConnectors).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(readConnectors).toHaveBeenCalledTimes(24);
    // A page drawn anew without a network is gone, with what is being typed on it.
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it('shows that the first read is over, and stops looking', async () => {
    vi.useFakeTimers();
    cannotLook();
    show(connected({ status: 'syncing' }));
    expect(screen.getByText('Reading')).toBeTruthy();
    // One look that fails changes nothing.
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.getByText('Reading')).toBeTruthy();
    stored(connected());
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.queryByText('Reading')).toBeNull();
    vi.mocked(readConnectors).mockClear();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(readConnectors).not.toHaveBeenCalled();
  });

  it('asks before it disconnects, then shows it as not connected', async () => {
    vi.mocked(disconnect).mockResolvedValue({ ok: true, data: null });
    show(connected());
    fireEvent.click(button('Google Drive'));
    fireEvent.click(button(DISCONNECT));
    expect(disconnect).not.toHaveBeenCalled();
    confirm();
    expect(await screen.findByText('Google Drive is disconnected.')).toBeTruthy();
    expect(screen.queryByText(/names kept/)).toBeNull();
    expect(screen.queryByText('Connected')).toBeNull();
    expect(button(CONNECT)).toBeTruthy();
  });

  it('keeps it when the person changes their mind', () => {
    show(connected());
    fireEvent.click(button(DISCONNECT));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(disconnect).not.toHaveBeenCalled();
  });

  it('says so when it could not disconnect, and still shows it as connected', async () => {
    vi.mocked(disconnect).mockResolvedValue(failure('internal'));
    show(connected());
    fireEvent.click(button(DISCONNECT));
    confirm();
    expect(await screen.findByText(/could not be disconnected/)).toBeTruthy();
    expect(button(DISCONNECT)).toBeTruthy();
  });

  it.each(['offline', 'unreachable', 'unexpected'])(
    'says that it may be disconnected when no clear answer came: %s',
    async (code) => {
      vi.mocked(disconnect).mockResolvedValue(failure(code));
      show(connected());
      fireEvent.click(button(DISCONNECT));
      confirm();
      expect(await screen.findByText(UNSURE_MESSAGE)).toBeTruthy();
      expect(screen.queryByText(/could not be disconnected/)).toBeNull();
      expect(button(DISCONNECT)).toBeTruthy();
    },
  );

  const REFUSED = /^Google Drive was not connected\. .*tell your admin/;
  const away = { id: 'google_drive', name: 'Google Drive' };

  it('says what to do when the person comes back without having finished, once', () => {
    leaveFor(away);
    show(connection());
    expect(screen.getByText(REFUSED)).toBeTruthy();
    expect(button(CONNECT)).toBeTruthy();
    cleanup();
    show(connection());
    expect(screen.queryByText(REFUSED)).toBeNull();
  });

  it('says so too when the browser brings back the page as it was left', async () => {
    vi.mocked(startSignIn).mockResolvedValue({ ok: true, data: { url: URL_ } });
    show(connection());
    fireEvent.click(button(CONNECT));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(URL_));
    expect(screen.queryByText(REFUSED)).toBeNull();
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(screen.getByText(REFUSED)).toBeTruthy();
  });

  it('says nothing about a sign-in of long ago, or of an account that is not offered', () => {
    leaveFor(away, Date.now() - 16 * 60_000);
    show(connection());
    expect(screen.queryByText(REFUSED)).toBeNull();
    cleanup();
    leaveFor({ id: 'linear', name: 'Linear' });
    show(connection());
    expect(screen.queryByText(/was not connected/)).toBeNull();
  });

  it('says beside Connect what coaches may use', () => {
    show(connection());
    expect(screen.getByText(COACHES_LINE)).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('turns it off for one account, and on again', async () => {
    vi.mocked(letCoachesUse).mockResolvedValue({ ok: true, data: null });
    show(connected({ coachesMayUse: true }));
    fireEvent.click(button('Google Drive'));
    const isOn = () => screen.getByRole<HTMLInputElement>('switch').checked;
    expect(isOn()).toBe(true);
    fireEvent.click(screen.getByRole('switch'));
    expect(await screen.findByText(/no longer use Google Drive/)).toBeTruthy();
    expect(letCoachesUse).toHaveBeenCalledWith('google_drive', false);
    expect(isOn()).toBe(false);
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(isOn()).toBe(true));
    expect(letCoachesUse).toHaveBeenLastCalledWith('google_drive', true);
  });

  it('keeps the switch as it was when the answer was not saved', async () => {
    vi.mocked(letCoachesUse).mockResolvedValue(failure('internal'));
    show(connected({ coachesMayUse: true }));
    fireEvent.click(button('Google Drive'));
    fireEvent.click(screen.getByRole('switch'));
    expect(await screen.findByText(/was not saved/)).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('switch').checked).toBe(true);
  });

  it('says that the switch may be saved when no answer came', async () => {
    vi.mocked(letCoachesUse).mockResolvedValue(failure('offline'));
    show(connected({ coachesMayUse: true }));
    fireEvent.click(button('Google Drive'));
    fireEvent.click(screen.getByRole('switch'));
    expect(await screen.findByText(UNSURE_MESSAGE)).toBeTruthy();
  });

  it('has no switch for a calendar, which coaches get nothing from', () => {
    show(connected({ coachesMayUse: null }));
    fireEvent.click(button('Google Drive'));
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('draws an account the project has no picture for', () => {
    show(connection({ provider: 'other', name: 'Other' }));
    expect(button('Connect Other')).toBeTruthy();
    expect(document.querySelector('li img')).toBeNull();
  });
});
