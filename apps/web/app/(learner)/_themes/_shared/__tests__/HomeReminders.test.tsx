import { act, cleanup, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../test/render';
import type { Reminder } from '../../../_home/due-reminders';
import { FrameTheme } from '../../same-theme';
import { HomeReminders } from '../HomeReminders';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const now = Date.parse('2026-12-27T12:00:00Z');
const first: Reminder = {
  id: 'code',
  title: 'Code of conduct',
  href: '/courses/code/items/next',
  action: 'Continue',
  due: '2026-12-26T23:59:59Z',
  cover: '/code.jpg',
};
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  push.mockClear();
});

it('shows each course only once and takes the learner to the selected course', () => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const second: Reminder = {
    ...first,
    id: 'fire',
    title: 'Fire safety',
    action: 'Start',
    href: '/courses/fire',
    due: '2026-12-28T23:59:59Z',
  };
  const page = renderInTheme(<HomeReminders courses={[second, first, first]} now={now} />);
  expect(page.getAllByRole('listitem')).toHaveLength(2);
  expect(page.getAllByRole('listitem')[0]?.textContent).toContain(
    '1 day late, was due December 26',
  );
  expect(page.getByText('Due tomorrow, December 28')).toBeTruthy();
  fireEvent.click(page.getByRole('button', { name: 'Continue Code of conduct' }));
  expect(push).toHaveBeenCalledWith(first.href);
  fireEvent.click(page.getByRole('button', { name: 'Start Fire safety' }));
  expect(push).toHaveBeenLastCalledWith(second.href);
});

it.each([
  ['atlas', '1200px'],
  ['paper', '1200px'],
  ['studio', '560px'],
] as const)('has the width that suits the page in %s', (look, width) => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const page = renderInTheme(
    <FrameTheme.Provider value={look}>
      <HomeReminders courses={[first]} now={now} />
    </FrameTheme.Provider>,
  );
  const block = page.getByRole('region', { name: 'Due soon or late' });
  expect(getComputedStyle(block).maxWidth).toBe(width);
});

it('leaves no heading or empty card when nothing is due', () => {
  const page = renderInTheme(<HomeReminders courses={[]} now={now} />);
  expect(page.queryByRole('region')).toBeNull();
});

it.each(['timer', 'return', 'click'])('retires an expired reminder on %s', (reason) => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const course = { ...first, endsAt: new Date(now + 1000).toISOString() };
  const page = renderInTheme(<HomeReminders courses={[course]} now={now} />);
  const button = page.getByRole('button', { name: 'Continue Code of conduct' });
  if (reason === 'timer') {
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  } else {
    // The tab slept past the end without running its timer.
    vi.setSystemTime(now + 1000);
    if (reason === 'return') {
      fireEvent(document, new Event('visibilitychange'));
    } else {
      fireEvent.click(button);
    }
  }
  expect(push).not.toHaveBeenCalled();
  expect(page.queryByRole('region')).toBeNull();
});

it('updates a timed deadline while the learner keeps Home open', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const course = { ...first, due: new Date(now + 1000).toISOString() };
  const page = renderInTheme(<HomeReminders courses={[course]} now={now} />);
  expect(page.getByText('Due today, December 27').getAttribute('data-tone')).toBe('soon');
  act(() => {
    vi.advanceTimersByTime(1001);
  });
  expect(page.getByText('Overdue today, December 27').getAttribute('data-tone')).toBe('late');
});
