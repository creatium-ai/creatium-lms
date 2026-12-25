import { useEffect } from 'react';
import type { LivePlayable } from './use-course';

// The launch runs on the web server as the page opens; these reads pick up what it changed.
const READ_AFTER_MS = [1000, 3000, 8000];

/**
 * Watches for the server's word once a page on another site is open. That page may complete the
 * course itself, so the learner's return is watched until it is completed.
 */
export function useReadOnReturn(live: LivePlayable, opened: boolean): void {
  const { refresh } = live;
  const watching = opened && live.course.state !== 'completed';
  useEffect(() => {
    if (!watching) {
      return undefined;
    }
    const read = (): void => void refresh();
    const onVisible = (): void => (document.visibilityState === 'visible' ? read() : undefined);
    const timers = READ_AFTER_MS.map((ms) => window.setTimeout(read, ms));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [watching, refresh]);
}
