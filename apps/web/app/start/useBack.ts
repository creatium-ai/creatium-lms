import { useEffect, useEffectEvent, useRef } from 'react';

/** `later` is any screen after the first. When all is `done`, Back is the browser's own again. */
type Place = 'first' | 'later' | 'done';

/**
 * The browser's Back returns to the first screen, where it would otherwise leave the page. Asked
 * for while something is being sent, it waits for the answer.
 */
export function useBack(place: Place, busy: boolean, onBack: () => void): void {
  const added = useRef(false);
  const asked = useRef(false);
  const add = () => {
    window.history.pushState(null, '');
    added.current = true;
  };
  const goBack = useEffectEvent(() => {
    added.current = false;
    if (busy) {
      // Pressing Back again must still not leave the page.
      asked.current = true;
      add();
    } else {
      onBack();
    }
  });
  const answered = useEffectEvent(() => {
    if (asked.current && place === 'later') {
      onBack();
    }
    asked.current = false;
  });
  useEffect(() => {
    if (place === 'first' && added.current) {
      // Returned with a button, so the extra step is still there.
      added.current = false;
      window.history.back();
    }
    if (place !== 'later') {
      return undefined;
    }
    add();
    const listen = () => goBack();
    window.addEventListener('popstate', listen);
    return () => window.removeEventListener('popstate', listen);
  }, [place]);
  useEffect(() => {
    if (!busy) {
      answered();
    }
  }, [busy]);
}
