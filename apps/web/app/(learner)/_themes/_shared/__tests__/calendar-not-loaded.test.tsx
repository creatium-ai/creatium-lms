import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { makeCalendarLink } from '../../../_client/calendar-link';
import { THEMES } from '../../index';
import type { SettingsProps } from '../../types';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/calendar-link', () => ({
  makeCalendarLink: vi.fn(),
  endCalendarLink: vi.fn(),
  readCalendarLink: vi.fn(),
}));

const SINCE = '2026-12-05T09:00:00.000Z';
const LINK = 'https://lms.example.org/learner-api/calendar/first.ics';

describe.each(THEMES)('a calendar link that could not be read, in $name', ({ Settings }) => {
  const page = (calendar: SettingsProps['calendar']) => (
    <Settings connectors={[]} calendar={calendar} />
  );
  const card = () => within(screen.getByRole('region', { name: 'Due dates in your calendar' }));
  const button = (name: string) => card().getByRole('button', { name });

  beforeEach(() => resetNavigation('/settings'));
  afterEach(cleanup);

  it('is asked for again from its card, which then has the keyboard', async () => {
    const { rerender } = renderInTheme(page('failed'));
    expect(card().queryByRole('button', { name: 'Make a link' })).toBeNull();
    button('Try again').focus();
    fireEvent.click(button('Try again'));
    expect(navigation.refresh).toHaveBeenCalledOnce();
    rerender(page({ since: null }));
    await waitFor(() => expect(document.activeElement).toBe(button('Make a link')));
  });

  it('leaves the keyboard where the person went meanwhile', () => {
    const { rerender } = renderInTheme(page('failed'));
    fireEvent.click(button('Try again'));
    const other = document.body.appendChild(document.createElement('input'));
    other.focus();
    rerender(page({ since: null }));
    expect(button('Make a link')).toBeTruthy();
    expect(document.activeElement).toBe(other);
    other.remove();
  });

  it('does not take away a link that was just made', async () => {
    vi.mocked(makeCalendarLink).mockResolvedValue({ ok: true, data: { since: SINCE, url: LINK } });
    const { rerender } = renderInTheme(page({ since: null }));
    fireEvent.click(button('Make a link'));
    await screen.findByDisplayValue(LINK);
    rerender(page('failed'));
    expect(screen.getByDisplayValue(LINK)).toBeTruthy();
  });
});
