import { useCallback, useEffect, useRef } from 'react';

type Run = () => void;

/**
 * Holds something back until the press that is going on has reached its button. A press takes the
 * focus from a field first: what is drawn then would move the button from under the pointer.
 */
export function useAfterPress(): (run: Run) => void {
  const isDown = useRef(false);
  const held = useRef<Run | null>(null);
  const release = useCallback((): void => {
    const run = held.current;
    held.current = null;
    run?.();
  }, []);
  useEffect(() => {
    const listening = new AbortController();
    const on = (type: string, run: Run): void =>
      window.addEventListener(type, run, { capture: true, signal: listening.signal });
    const up = (): void => {
      isDown.current = false;
      // A press that ends beside its button makes no click.
      setTimeout(release);
    };
    on('pointerdown', () => {
      isDown.current = true;
    });
    on('pointerup', up);
    on('pointercancel', up);
    // Before the button hears it: a list that opens then finds its field where it stays.
    on('click', release);
    return () => {
      held.current = null;
      listening.abort();
    };
  }, [release]);
  return useCallback(
    (run) => {
      held.current = run;
      if (!isDown.current) {
        setTimeout(release);
      }
    },
    [release],
  );
}
