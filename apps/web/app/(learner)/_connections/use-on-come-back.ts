import { useEffect } from 'react';

/** A page the browser kept while the person was away signing in comes back as it was left. */
export function useOnComeBack(run: () => void): void {
  useEffect(() => {
    const onShow = (event: PageTransitionEvent): void => {
      if (event.persisted) {
        run();
      }
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  });
}
