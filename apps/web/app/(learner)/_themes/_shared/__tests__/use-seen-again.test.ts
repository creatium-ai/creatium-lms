import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSeenAgain } from '../use-seen-again';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function startReading() {
  let release = (): void => undefined;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const read = vi.fn(async (): Promise<void> => undefined).mockReturnValueOnce(pending);
  const { unmount } = renderHook(() => useSeenAgain(read));
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  const show = (state: DocumentVisibilityState) => {
    visibility.mockReturnValue(state);
    fireEvent(document, new Event('visibilitychange'));
  };
  const visit = () => {
    show('hidden');
    show('visible');
    fireEvent.focus(window);
  };
  visit();
  expect(read).toHaveBeenCalledTimes(1);
  return { read, show, visit, unmount, finish: () => act(async () => release()) };
}

it('ignores duplicate focus while reading a single return', async () => {
  const { read, finish } = startReading();
  fireEvent.focus(window);
  await finish();
  expect(read).toHaveBeenCalledTimes(1);
});

it('coalesces further visits into one read after the current one', async () => {
  const { read, finish, visit } = startReading();
  visit();
  visit();
  expect(read).toHaveBeenCalledTimes(1);
  await finish();
  expect(read).toHaveBeenCalledTimes(2);
});

it('waits if the tab is hidden again before the first read ends', async () => {
  const { read, finish, visit, show } = startReading();
  visit();
  show('hidden');
  await finish();
  expect(read).toHaveBeenCalledTimes(1);
  show('visible');
  expect(read).toHaveBeenCalledTimes(2);
});

it('forgets the queued return on unmount', async () => {
  const { read, finish, visit, unmount } = startReading();
  visit();
  unmount();
  await finish();
  expect(read).toHaveBeenCalledTimes(1);
});
