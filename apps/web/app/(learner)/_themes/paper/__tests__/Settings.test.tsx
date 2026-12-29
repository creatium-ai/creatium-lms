import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connected, connection } from '../../../../../test/connections';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { disconnect } from '../../../_client/learner-api';
import { readConnectors } from '../../../_client/my-settings';
import { connectorOf } from '../../../_connections/connection-copy';
import type { Connector } from '../../../_learning/model';
import { Loading } from '../loading/Loading';
import { Settings } from '../Settings';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', () => ({
  startSignIn: vi.fn(),
  disconnect: vi.fn(),
  letCoachesUse: vi.fn(),
}));
vi.mock('../../../_client/my-settings', () => ({ readConnectors: vi.fn(), readMyName: vi.fn() }));

const OFFERED = connectorOf(connection());
const HELD = connectorOf(connected());
const apps = () => screen.queryByRole('region', { name: 'Your apps' });
const settings = (connectors: readonly Connector[]) => <Settings connectors={connectors} />;

beforeEach(() => resetNavigation('/settings'));
afterEach(cleanup);

describe('"Your apps" in Settings', () => {
  it('is not there while the company has turned on none, and leaves no heading behind', () => {
    renderInTheme(settings([]));
    expect(apps()).toBeNull();
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.queryByText(/connectors/)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each([
    ['an app the company turned on', OFFERED],
    ['an account that is still connected', HELD],
  ])('is there with %s', (_, connector) => {
    renderInTheme(settings([connector]));
    expect(screen.getByRole('heading', { name: 'Your apps' })).toBeTruthy();
  });

  it('comes when an app is turned on while the page is open', () => {
    const { rerender } = renderInTheme(settings([]));
    rerender(settings([OFFERED]));
    expect(apps()).not.toBeNull();
  });

  it('stays to say that the last account is disconnected, when no app is left', async () => {
    vi.mocked(disconnect).mockResolvedValue({ ok: true, data: null });
    vi.mocked(readConnectors).mockResolvedValue({ ok: true, data: { items: [] } });
    const { rerender } = renderInTheme(settings([HELD]));
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    const question = within(screen.getByRole('alertdialog'));
    fireEvent.click(question.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(screen.getByText('Google Drive is disconnected.')).toBeTruthy());
    rerender(settings([]));
    expect(screen.getByText('Google Drive is disconnected.')).toBeTruthy();
    expect(screen.getByText('Your admin has not turned on any connectors yet.')).toBeTruthy();
  });

  it('has no place in the loading shape once it is known to be missing', () => {
    const rows = () => document.querySelectorAll('li').length;
    renderInTheme(settings([OFFERED]));
    cleanup();
    renderInTheme(<Loading screen="settings" hasCoach />);
    expect(rows()).toBeGreaterThan(0);
    cleanup();
    renderInTheme(settings([]));
    cleanup();
    renderInTheme(<Loading screen="settings" hasCoach />);
    expect(rows()).toBe(0);
    expect(screen.queryByText('Edit')).not.toBeNull();
  });
});
