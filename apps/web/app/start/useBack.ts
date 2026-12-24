import { useEffect, useEffectEvent } from 'react';

/** The browser's Back returns to the first screen, where it would otherwise leave the page. */
export function useBack(open: boolean, onBack: () => void): void {
  const back = useEffectEvent(onBack);
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    window.history.pushState(null, '');
    const listen = () => back();
    window.addEventListener('popstate', listen);
    return () => window.removeEventListener('popstate', listen);
  }, [open]);
}
