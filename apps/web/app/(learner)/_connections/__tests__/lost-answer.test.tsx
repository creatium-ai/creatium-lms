import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ConnectorState } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../test/connections';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { disconnect, letCoachesUse } from '../../_client/learner-api';
import { readConnectors } from '../../_client/my-settings';
import { LOOK_AGAIN } from '../../_client/what-is-stored';
import { Settings } from '../../_themes/paper/Settings';
import { connectorOf, NOBODY_KNOWS } from '../connection-copy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({
  startSignIn: vi.fn(),
  disconnect: vi.fn(),
  letCoachesUse: vi.fn(),
}));
vi.mock('../../_client/my-settings', () => ({ readConnectors: vi.fn() }));

const DISCONNECT = 'Disconnect Google Drive';
const CODES = ['offline', 'unreachable', 'unexpected'];
const failure = (code: string) => ({
  ok: false as const,
  failure: { code, status: 500, requestId: null },
});
const stored = (...items: ConnectorState[]) =>
  vi.mocked(readConnectors).mockResolvedValue({ ok: true, data: { items } });
const cannotLook = () => vi.mocked(readConnectors).mockResolvedValue(failure('offline'));
const button = (name: string) => screen.getByRole('button', { name });
const coaches = () => screen.getByRole<HTMLInputElement>('switch');
const said = () => screen.getByRole('alert').textContent;
const news = () => screen.getAllByRole('status').map(({ textContent }) => textContent);

/** The page as it opens, with the same accounts stored. */
function show(item: ConnectorState) {
  stored(item);
  renderInTheme(<Settings connectors={[connectorOf(item)]} />);
  fireEvent.click(button('Google Drive'));
}
const comeBack = () => act(async () => void window.dispatchEvent(new Event('focus')));
/** Words are on the page a moment before the effects of the same change have run. */
const effectsRan = () => act(async () => new Promise<void>((done) => void setImmediate(done)));

beforeEach(() => {
  resetNavigation('/settings');
  vi.mocked(disconnect).mockReset();
  vi.mocked(letCoachesUse).mockReset();
  vi.mocked(readConnectors).mockReset();
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the yes to coaches, when its answer is lost', () => {
  it.each(CODES)('shows the yes that is stored (%s)', async (code) => {
    show(connected({ coachesMayUse: false }));
    vi.mocked(letCoachesUse).mockResolvedValue(failure(code));
    stored(connected({ coachesMayUse: true }));
    fireEvent.click(coaches());
    await waitFor(() => expect(coaches().checked).toBe(true));
    expect(news()).toContain('Coaches and roleplays may use Google Drive.');
    expect(said()).toBe('');
  });

  it('says that it was not saved once it knows', async () => {
    show(connected({ coachesMayUse: false }));
    vi.mocked(letCoachesUse).mockResolvedValue(failure('offline'));
    fireEvent.click(coaches());
    await waitFor(() => expect(said()).toBe('That was not saved. Try again.'));
    expect(coaches().checked).toBe(false);
    expect(screen.queryByRole('button', { name: LOOK_AGAIN })).toBeNull();
  });

  it('says that nobody knows, and shows what is stored on another look', async () => {
    show(connected({ coachesMayUse: false }));
    vi.mocked(letCoachesUse).mockResolvedValue(failure('offline'));
    cannotLook();
    fireEvent.click(coaches());
    await waitFor(() => expect(said()).toBe(NOBODY_KNOWS));
    // Neither the old state nor the new one is shown as certain.
    expect(screen.queryByRole('switch')).toBeNull();
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: /Coaches and roleplays/ });
    expect(box.indeterminate).toBe(true);
    expect(screen.getByText('Not known')).toBeTruthy();
    expect(screen.queryByText(/names kept/)).toBeNull();
    button(LOOK_AGAIN).focus();
    fireEvent.click(button(LOOK_AGAIN));
    await waitFor(() => expect(readConnectors).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(said()).toBe(NOBODY_KNOWS));

    stored(connected({ coachesMayUse: true }));
    fireEvent.click(button(LOOK_AGAIN));
    await waitFor(() => expect(coaches().checked).toBe(true));
    expect(said()).toBe('');
    expect(letCoachesUse).toHaveBeenCalledTimes(1);
  });

  it.each([
    { was: false, asked: 'yes' },
    { was: true, asked: 'no' },
  ])('sends nothing more while nobody knows whether the $asked is stored', async ({ was }) => {
    show(connected({ coachesMayUse: was }));
    vi.mocked(letCoachesUse).mockResolvedValue(failure('offline'));
    cannotLook();
    fireEvent.click(coaches());
    await waitFor(() => expect(said()).toBe(NOBODY_KNOWS));
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: /Coaches and roleplays/ });
    expect(box.getAttribute('aria-disabled')).toBe('true');
    expect(box.disabled).toBe(false);
    box.focus();
    fireEvent.click(box);
    expect(letCoachesUse).toHaveBeenCalledTimes(1);
    // A press alone would make the browser show the old answer as if it were certain.
    expect(box.indeterminate).toBe(true);
    expect(document.activeElement).toBe(box);
    expect(button(LOOK_AGAIN).getAttribute('aria-disabled')).not.toBe('true');

    stored(connected({ coachesMayUse: !was }));
    fireEvent.click(button(LOOK_AGAIN));
    await waitFor(() => expect(coaches().checked).toBe(!was));
    expect(coaches().getAttribute('aria-disabled')).toBe('false');
    vi.mocked(letCoachesUse).mockResolvedValue({ ok: true, data: null });
    stored(connected({ coachesMayUse: was }));
    fireEvent.click(coaches());
    await waitFor(() => expect(coaches().checked).toBe(was));
    expect(vi.mocked(letCoachesUse).mock.calls).toEqual([
      ['google_drive', !was],
      ['google_drive', was],
    ]);
  });

  it('sees it by itself when the person comes back to the window', async () => {
    show(connected({ coachesMayUse: false }));
    vi.mocked(letCoachesUse).mockResolvedValue(failure('offline'));
    cannotLook();
    fireEvent.click(coaches());
    await waitFor(() => expect(said()).toBe(NOBODY_KNOWS));
    stored(connected({ coachesMayUse: true }));
    await effectsRan();
    await comeBack();
    await waitFor(() => expect(readConnectors).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(coaches().checked).toBe(true));
    expect(said()).toBe('');
    expect(screen.queryByRole('button', { name: LOOK_AGAIN })).toBeNull();
  });
});

describe('a yes to coaches that is stored only after the first look', () => {
  const REFUSED = 'That was not saved. Try again.';
  const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show(connected({ coachesMayUse: false }));
    vi.mocked(letCoachesUse).mockResolvedValue(failure('offline'));
    fireEvent.click(coaches());
    await waitFor(() => expect(said()).toBe(REFUSED));
  });

  it('is shown and said once it is', async () => {
    stored(connected({ coachesMayUse: true }));
    await later();
    expect(coaches().checked).toBe(true);
    expect(said()).toBe('');
    expect(news()).toContain('Coaches and roleplays may use Google Drive.');
  });

  it('is looked for once, and what is said stays when it never comes', async () => {
    await later();
    await later();
    expect(readConnectors).toHaveBeenCalledTimes(2);
    expect(coaches().checked).toBe(false);
    expect(said()).toBe(REFUSED);
  });

  it('changes nothing when that look fails', async () => {
    cannotLook();
    await later();
    expect(coaches().checked).toBe(false);
    expect(said()).toBe(REFUSED);
  });

  it('is not looked for any more once something newer is saved', async () => {
    let save = (): void => undefined;
    vi.mocked(letCoachesUse).mockReturnValue(
      new Promise((resolve) => {
        save = () => resolve({ ok: true, data: null });
      }),
    );
    fireEvent.click(coaches());
    await later();
    expect(readConnectors).toHaveBeenCalledTimes(1);
    stored(connected({ coachesMayUse: true }));
    await act(async () => save());
    await later();
    expect(readConnectors).toHaveBeenCalledTimes(2);
  });

  it('is not looked for once the page is left', async () => {
    cleanup();
    await later();
    expect(readConnectors).toHaveBeenCalledTimes(1);
  });
});

describe('disconnecting, when its answer is lost', () => {
  const leave = async () => {
    fireEvent.click(button(DISCONNECT));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }),
    );
  };

  it('shows that it is gone', async () => {
    show(connected());
    vi.mocked(disconnect).mockResolvedValue(failure('offline'));
    stored(connection());
    await leave();
    expect(await screen.findByText('Google Drive is disconnected.')).toBeTruthy();
    expect(button('Connect Google Drive')).toBeTruthy();
  });

  it('says that it could not be done once it knows', async () => {
    show(connected());
    vi.mocked(disconnect).mockResolvedValue(failure('offline'));
    await leave();
    await waitFor(() => expect(said()).toMatch(/could not be disconnected/));
    expect(button(DISCONNECT)).toBeTruthy();
  });

  it('says that nobody knows when it cannot look', async () => {
    show(connected());
    vi.mocked(disconnect).mockResolvedValue(failure('offline'));
    cannotLook();
    await leave();
    await waitFor(() => expect(said()).toBe(NOBODY_KNOWS));
    expect(button(LOOK_AGAIN)).toBeTruthy();
    expect(screen.getByText('Not known')).toBeTruthy();
  });

  it('can be asked for again meanwhile, which still disconnects', async () => {
    show(connected());
    vi.mocked(disconnect).mockResolvedValue(failure('offline'));
    cannotLook();
    await leave();
    await waitFor(() => expect(said()).toBe(NOBODY_KNOWS));
    vi.mocked(disconnect).mockResolvedValue(failure('not_found'));
    stored(connection());
    await leave();
    expect(await screen.findByText('Google Drive is disconnected.')).toBeTruthy();
    expect(button('Connect Google Drive')).toBeTruthy();
    expect(screen.queryByRole('button', { name: LOOK_AGAIN })).toBeNull();
  });

  it('stays unknown while something else fails, until it is read', async () => {
    const other = connected({ provider: 'notion', name: 'Notion', coachesMayUse: false });
    renderInTheme(<Settings connectors={[connected(), other].map(connectorOf)} />);
    vi.mocked(disconnect).mockResolvedValue(failure('offline'));
    cannotLook();
    await leave();
    await waitFor(() => expect(said()).toBe(NOBODY_KNOWS));
    fireEvent.click(button('Notion'));
    vi.mocked(letCoachesUse).mockResolvedValue(failure('internal'));
    fireEvent.click(coaches());
    await waitFor(() => expect(said()).toBe('That was not saved. Try again.'));
    expect(screen.getByText('Not known')).toBeTruthy();
    stored(connection(), other);
    fireEvent.click(button(LOOK_AGAIN));
    expect(await screen.findByText('Google Drive is disconnected.')).toBeTruthy();
    expect(screen.queryByText('Not known')).toBeNull();
  });
});

describe('what was changed in another window', () => {
  it('shows on a page that Back brought as it was drawn before, and only there is asked', async () => {
    const drawn = [connectorOf(connected({ coachesMayUse: true }))];
    stored(connected({ coachesMayUse: false }));
    renderInTheme(<Settings connectors={drawn} />);
    fireEvent.click(button('Google Drive'));
    expect(readConnectors).not.toHaveBeenCalled();
    cleanup();
    renderInTheme(<Settings connectors={drawn} />);
    fireEvent.click(button('Google Drive'));
    await waitFor(() => expect(coaches().checked).toBe(false));
  });

  it('shows once the person comes back to this window', async () => {
    show(connected({ coachesMayUse: true }));
    stored(connected({ coachesMayUse: false }));
    await comeBack();
    await waitFor(() => expect(coaches().checked).toBe(false));
  });

  it('leaves the list as it is when nothing answers', async () => {
    show(connected({ coachesMayUse: true }));
    cannotLook();
    await comeBack();
    expect(coaches().checked).toBe(true);
    expect(said()).toBe('');
  });

  it('is one look for one return, however often the browser says so', async () => {
    show(connected());
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(readConnectors).toHaveBeenCalledTimes(1);
  });

  it('is not looked for while something is being saved', async () => {
    show(connected({ coachesMayUse: false }));
    let save = (): void => undefined;
    vi.mocked(letCoachesUse).mockReturnValue(
      new Promise((resolve) => {
        save = () => resolve({ ok: true, data: null });
      }),
    );
    fireEvent.click(coaches());
    await comeBack();
    expect(readConnectors).not.toHaveBeenCalled();
    stored(connected({ coachesMayUse: true }));
    await act(async () => save());
    expect(coaches().checked).toBe(true);
  });

  it('does not undo a change made here with an older answer', async () => {
    show(connected({ coachesMayUse: true }));
    let answer = (): void => undefined;
    vi.mocked(readConnectors).mockReturnValueOnce(
      new Promise((resolve) => {
        const items = [connected({ coachesMayUse: true })];
        answer = () => resolve({ ok: true, data: { items } });
      }),
    );
    await comeBack();
    cannotLook();
    vi.mocked(letCoachesUse).mockResolvedValue({ ok: true, data: null });
    fireEvent.click(coaches());
    await waitFor(() => expect(coaches().checked).toBe(false));
    await waitFor(() => expect(readConnectors).toHaveBeenCalledTimes(2));
    await act(async () => answer());
    expect(coaches().checked).toBe(false);
  });
});
