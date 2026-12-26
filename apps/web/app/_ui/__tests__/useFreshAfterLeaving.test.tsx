import { cleanup, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useFreshAfterLeaving } from '../useFreshAfterLeaving';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => router.refresh.mockReset());
afterEach(cleanup);

// In strict mode an effect runs, is cleaned up and runs again while the page is shown.
it.each([
  ['once', undefined],
  ['twice, as in strict mode', StrictMode],
])('waits until the person leaves, with effects run %s', (_how, wrapper) => {
  const { result, unmount } = renderHook(() => useFreshAfterLeaving(), { wrapper });
  result.current();
  expect(router.refresh).not.toHaveBeenCalled();
  unmount();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it('drops the pages at once when it is marked after the person left', () => {
  const { result, unmount } = renderHook(() => useFreshAfterLeaving());
  unmount();
  expect(router.refresh).not.toHaveBeenCalled();
  result.current();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it('does nothing for a page that was never marked', () => {
  renderHook(() => useFreshAfterLeaving()).unmount();
  expect(router.refresh).not.toHaveBeenCalled();
});
