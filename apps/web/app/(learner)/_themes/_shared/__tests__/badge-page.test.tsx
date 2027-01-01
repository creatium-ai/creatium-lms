import type { MyBadge } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { closeBadgePage, openBadgePage } from '../../../_client/badge-page';
import { THEMES } from '../../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/badge-page', () => ({ openBadgePage: vi.fn(), closeBadgePage: vi.fn() }));

const KEY = 'Ab-_'.repeat(10) + 'xyz';
const BADGE: MyBadge = {
  ...{ id: '11111111-1111-4111-8111-111111111111', name: 'First aid', shape: 'star' },
  ...{ about: 'Finished the training.', givenAt: '2026-12-31T08:00:00.000Z', pageKey: null },
};
const failure = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

describe.each(THEMES)('the public page of a badge, in $name', ({ Settings }) => {
  const user = userEvent.setup();
  const show = (pageKey: string | null | undefined = null) =>
    renderInTheme(
      <Settings
        connectors={[]}
        badges={{ items: [{ ...BADGE, pageKey }], colors: STANDARD_LOOK }}
      />,
    );
  const mine = () => within(screen.getByRole('region', { name: 'Badges' }));
  const control = () => mine().getByRole<HTMLInputElement>('switch', { name: /First aid/ });
  const link = () => mine().queryByRole('link', { name: /Open page/ });
  const answer = (name: string) =>
    user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));

  beforeEach(() => {
    resetNavigation('/settings');
    vi.mocked(openBadgePage)
      .mockReset()
      .mockResolvedValue({ ok: true, data: { pageKey: KEY } });
    vi.mocked(closeBadgePage).mockReset().mockResolvedValue({ ok: true, data: null });
  });
  afterEach(cleanup);

  it('is off at first, and says who could see it', () => {
    show();
    expect(control().checked).toBe(false);
    expect(link()).toBeNull();
    expect(mine().getByText(/Anyone with the link .* never your email/)).toBeTruthy();
  });

  it('is turned on once, also for a double press, and its whole address is copied', async () => {
    show();
    await user.dblClick(control());
    await waitFor(() => expect(control().checked).toBe(true));
    expect(openBadgePage).toHaveBeenCalledTimes(1);
    expect(openBadgePage).toHaveBeenCalledWith(BADGE.id);
    expect(link()?.getAttribute('href')).toBe(`/public/badges/${KEY}`);
    expect(mine().getByRole('status').textContent).toBe('The public page is on.');
    expect(navigation.refresh).toHaveBeenCalled();
    await user.click(mine().getByRole('button', { name: /Copy link/ }));
    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/public/badges/${KEY}`,
    );
  });

  it('asks before it is turned off', async () => {
    show(KEY);
    await user.click(control());
    expect(closeBadgePage).not.toHaveBeenCalled();
    expect(control().checked).toBe(true);
    await answer('Turn off');
    await waitFor(() => expect(control().checked).toBe(false));
    expect(closeBadgePage).toHaveBeenCalledWith(BADGE.id);
    expect(link()).toBeNull();
  });

  it.each([
    ['conflict', 409, 'Add your name first. The public page shows it.'],
    ['not_found', 404, 'You no longer have this badge.'],
    ['offline', 0, 'No answer came. Check your connection and try again.'],
  ])('says why it stays off after %s', async (code, status, words) => {
    vi.mocked(openBadgePage).mockResolvedValue(failure(code, status));
    show();
    await user.click(control());
    await waitFor(() => expect(mine().getByRole('alert').textContent).toBe(words));
    expect(control().checked).toBe(false);
  });

  it('is not offered by an API that does not have it yet', () => {
    renderInTheme(
      <Settings
        connectors={[]}
        badges={{ items: [{ ...BADGE, pageKey: undefined }], colors: STANDARD_LOOK }}
      />,
    );
    expect(mine().queryByRole('switch')).toBeNull();
    expect(mine().queryByText(/Anyone with the link/)).toBeNull();
  });
});
