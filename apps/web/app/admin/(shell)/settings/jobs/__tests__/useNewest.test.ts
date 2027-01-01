import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation } from '../../../../../../test/next-navigation';
import { useNewest } from '../useNewest';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);

const minute = 60_000;
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  navigation.refresh.mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('reads once on return even if the tab froze just before a poll', () => {
  const seen = vi.spyOn(document, 'visibilityState', 'get');
  renderHook(useNewest);
  pass(minute - 1);
  seen.mockReturnValue('hidden');
  fireEvent(document, new Event('visibilitychange'));
  // Time passes without the browser running the interval.
  vi.setSystemTime(Date.now() + 15 * minute);
  fireEvent(window, new Event('focus'));
  expect(navigation.refresh).not.toHaveBeenCalled();
  seen.mockReturnValue('visible');
  fireEvent(document, new Event('visibilitychange'));
  fireEvent(window, new Event('focus'));
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
  pass(1);
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
  pass(minute - 1);
  expect(navigation.refresh).toHaveBeenCalledTimes(2);
});

it('keeps polling through regular activity and stops after five idle minutes', () => {
  renderHook(useNewest);
  for (let i = 0; i < 12; i++) {
    pass(minute / 2);
    fireEvent.pointerMove(document.body);
  }
  expect(navigation.refresh).toHaveBeenCalledTimes(6);
  pass(10 * minute);
  expect(navigation.refresh).toHaveBeenCalledTimes(10);
  fireEvent.keyDown(document.body);
  expect(navigation.refresh).toHaveBeenCalledTimes(11);
});
