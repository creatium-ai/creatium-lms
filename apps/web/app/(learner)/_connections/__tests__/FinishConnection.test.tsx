import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { finishSignIn } from '../../_client/learner-api';
import { readConnectors } from '../../_client/my-settings';
import { backFrom, leaveFor } from '../away';
import { FinishConnection } from '../FinishConnection';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({ finishSignIn: vi.fn() }));
vi.mock('../../_client/my-settings', () => ({ readConnectors: vi.fn() }));

const show = (over: object = {}) =>
  renderInTheme(
    <StrictMode>
      <FinishConnection state="s" code="c" declined={false} refused={false} {...over} />
    </StrictMode>,
  );

beforeEach(() => {
  resetNavigation('/connections/return');
  vi.mocked(finishSignIn).mockReset();
  vi.mocked(readConnectors).mockReset();
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('coming back from the provider', () => {
  it('hands over the answer once and goes on, leaving the code out of the history', async () => {
    vi.mocked(finishSignIn).mockResolvedValue({
      ok: true,
      data: { provider: 'google_drive', name: 'Google Drive' },
    });
    show();
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/settings?connected=google_drive'),
    );
    expect(finishSignIn).toHaveBeenCalledTimes(1);
    expect(finishSignIn).toHaveBeenCalledWith({ state: 's', code: 'c' });
  });

  it.each([
    ['validation_failed', /was not finished, or took too long/],
    ['conflict', /Tell your admin/],
    ['provider_unavailable', /Wait a minute/],
  ])('says what to do after %s, with the way back', async (code, text) => {
    vi.mocked(finishSignIn).mockResolvedValue({
      ok: false,
      failure: { code, status: 400, requestId: null },
    });
    show();
    expect(await screen.findByText(text)).toBeTruthy();
    const back = screen.getByRole('link', { name: 'Back to Settings' });
    expect(back.getAttribute('href')).toBe('/settings');
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('says who refused it, and to tell the admin', async () => {
    leaveFor({ id: 'linear', name: 'Linear' });
    show({ code: '', refused: true });
    expect(await screen.findByText(/^Linear refused the sign-in.*Tell your admin/)).toBeTruthy();
    expect(finishSignIn).not.toHaveBeenCalled();
    // It was said here, so Settings does not say it again.
    expect(backFrom()).toBeNull();
  });

  it.each([
    [{ code: '', refused: true }, /The sign-in was refused/],
    [{ declined: true, refused: true }, /did not allow access/],
    [{ declined: true }, /did not allow access/],
    [{ code: '' }, /not complete/],
  ])('sends nothing when there is nothing to finish: %j', (over, text) => {
    show(over);
    expect(screen.getByText(text)).toBeTruthy();
    expect(finishSignIn).not.toHaveBeenCalled();
  });
});

describe('when the answer to the last step is lost', () => {
  const LOST = { ok: false as const, failure: { code: 'offline', status: 0, requestId: null } };
  const stored = (item: ReturnType<typeof connection>) =>
    vi.mocked(readConnectors).mockResolvedValue({ ok: true, data: { items: [item] } });
  const again = () => screen.getByRole('button', { name: 'Look again' });
  const maybe = () => screen.findByRole('heading', { name: 'Your account may be connected' });
  /** The API gives the provider 25 seconds, whether anybody still waits for its answer or not. */
  const provided = () => act(async () => void (await vi.advanceTimersByTimeAsync(30_100)));
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    leaveFor({ id: 'google_drive', name: 'Google Drive' });
    vi.mocked(finishSignIn).mockResolvedValue(LOST);
  });

  it.each([connected(), connected({ status: 'syncing' })])(
    'goes on when the account is connected ($status)',
    async (item) => {
      stored(item);
      show();
      await waitFor(() =>
        expect(navigation.replace).toHaveBeenCalledWith('/settings?connected=google_drive'),
      );
      expect(screen.queryByText('Your account is not connected')).toBeNull();
    },
  );

  it.each([connection(), connected({ status: 'needs_reconnecting' })])(
    'says that it is not connected only once the provider had its time ($status)',
    async (item) => {
      stored(item);
      show();
      expect(await maybe()).toBeTruthy();
      fireEvent.click(again());
      await waitFor(() => expect(readConnectors).toHaveBeenCalledTimes(2));
      expect(await maybe()).toBeTruthy();
      await provided();
      expect(screen.getByRole('heading', { name: 'Your account is not connected' })).toBeTruthy();
      expect(readConnectors).toHaveBeenCalledTimes(3);
      expect(navigation.replace).not.toHaveBeenCalled();
    },
  );

  it('goes on by itself when it is connected only after the first look', async () => {
    stored(connection());
    show();
    await maybe();
    stored(connected());
    await provided();
    expect(navigation.replace).toHaveBeenCalledWith('/settings?connected=google_drive');
    expect(finishSignIn).toHaveBeenCalledTimes(1);
  });

  it('does not look any more once the page is left', async () => {
    stored(connection());
    show();
    await maybe();
    cleanup();
    await provided();
    expect(readConnectors).toHaveBeenCalledTimes(1);
  });

  it('still says that nobody knows when the later look fails too', async () => {
    vi.mocked(readConnectors).mockResolvedValue(LOST);
    show();
    await maybe();
    await provided();
    expect(readConnectors).toHaveBeenCalledTimes(2);
    expect(await maybe()).toBeTruthy();
  });

  it('says that nobody knows when it cannot look, and goes on after another look', async () => {
    vi.mocked(readConnectors).mockResolvedValue(LOST);
    show();
    expect(
      await screen.findByRole('heading', { name: 'Your account may be connected' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Settings' })).toBeTruthy();
    stored(connected());
    fireEvent.click(again());
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/settings?connected=google_drive'),
    );
    // The code of the provider works once, so only the reading is done again.
    expect(finishSignIn).toHaveBeenCalledTimes(1);
  });

  it('does not guess when this browser forgot where the person came from', async () => {
    window.sessionStorage.clear();
    stored(connected());
    show();
    expect(
      await screen.findByRole('heading', { name: 'Your account may be connected' }),
    ).toBeTruthy();
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});
