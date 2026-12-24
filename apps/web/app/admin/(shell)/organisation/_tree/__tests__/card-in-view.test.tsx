import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { aUnit } from '../../../../../../test/org-units';
import { row, show } from '../../../../../../test/org-screen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ changeUnitAction: vi.fn() }));

const NORTH = aUnit({ name: 'North' });
const SOUTH = aUnit({ name: 'South' });
beforeEach(() => resetNavigation('/admin/organisation'));
afterEach(cleanup);

const isShown = (part: 'tree' | 'unit'): boolean => {
  const pane = document.querySelector<HTMLElement>(`[data-part="${part}"]`);
  return pane !== null && getComputedStyle(pane).display !== 'none';
};

describe('the list of teams and the page of one', () => {
  it('shows only the list until a unit is chosen', () => {
    show([NORTH, SOUTH]);
    expect([isShown('tree'), isShown('unit')]).toEqual([true, false]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Teams');
  });

  it('gives the chosen unit the page, with its name as the heading and the focus at its top', async () => {
    const { user } = show([NORTH, SOUTH]);
    await user.click(row('South'));
    const page = await screen.findByRole('region', { name: 'South' });
    expect([isShown('tree'), isShown('unit')]).toEqual([false, true]);
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toBe('South');
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'South' }));
  });

  it('goes back to the list with the keyboard on the row that was chosen', async () => {
    const { user } = show([NORTH, SOUTH]);
    await user.click(row('South'));
    await screen.findByRole('region', { name: 'South' });
    await user.click(screen.getByRole('button', { name: 'Back to teams' }));
    await waitFor(() => expect(isShown('tree')).toBe(true));
    await waitFor(() => expect(document.activeElement).toBe(row('South')));
  });
});
