import { useSyncExternalStore } from 'react';
import { vi } from 'vitest';

// Next makes native history changes visible to useSearchParams, including browser Back.
const subscribe = (tell: () => void) => {
  window.addEventListener('popstate', tell);
  return () => window.removeEventListener('popstate', tell);
};
export const router = { refresh: vi.fn(), push: vi.fn() };
export const navigationMock = {
  useSearchParams: () =>
    new URLSearchParams(useSyncExternalStore(subscribe, () => location.search)),
  useRouter: () => router,
};
