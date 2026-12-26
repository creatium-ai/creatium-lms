import { useEffect, useRef } from 'react';

/** Calls `seen` when the person comes back to this window, one call at a time. */
export function useSeenAgain(seen: () => Promise<void>): void {
  const latest = useRef(seen);
  const running = useRef(false);
  useEffect(() => {
    latest.current = seen;
  });
  useEffect(() => {
    const comeBack = async (): Promise<void> => {
      // Coming back to a tab says so twice: once for the tab and once for its window.
      if (document.visibilityState !== 'visible' || running.current) {
        return;
      }
      running.current = true;
      await latest.current();
      running.current = false;
    };
    const onBack = (): void => void comeBack();
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => {
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
    };
  }, []);
}
