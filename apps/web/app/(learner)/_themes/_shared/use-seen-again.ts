import { useEffect, useRef } from 'react';

function watchReturns(read: () => Promise<void>, queued: { current: boolean }) {
  let running = false;
  let away = false;
  const leave = () => {
    away = true;
  };
  const refresh = async () => {
    running = true;
    try {
      do {
        queued.current = false;
        await read();
      } while (queued.current && document.visibilityState === 'visible');
    } finally {
      running = false;
    }
  };
  const onBack = () => {
    if (document.visibilityState !== 'visible') {
      return leave();
    }
    // A tab can report visibility and focus together. Only another trip away needs a follow-up.
    if (running) {
      queued.current ||= away;
    } else {
      void refresh();
    }
    away = false;
  };
  document.addEventListener('visibilitychange', onBack);
  window.addEventListener('focus', onBack);
  window.addEventListener('blur', leave);
  return () => {
    queued.current = false;
    document.removeEventListener('visibilitychange', onBack);
    window.removeEventListener('focus', onBack);
    window.removeEventListener('blur', leave);
  };
}

/** One read at a time. A change made here can discard a queued return before it runs. */
export function useSeenAgain(seen: () => Promise<void>): () => void {
  const latest = useRef(seen);
  const queued = useRef(false);
  useEffect(() => {
    latest.current = seen;
  });
  useEffect(() => watchReturns(() => latest.current(), queued), []);
  return () => {
    queued.current = false;
  };
}
