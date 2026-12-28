import { useEffect, useRef } from 'react';

/** Long enough for a change that the server went on with after its answer was given up. */
const LATER_MS = 10_000;

export interface LaterLook {
  /** Runs `look` once, later. A newer one takes its place, and leaving the page drops it. */
  plan: (look: () => void, inMs?: number) => void;
  /** For when something newer is saved: what came of the change before no longer matters. */
  drop: () => void;
}

/**
 * One more look at what is stored. The server may still be at work on a change whose answer was
 * lost, so the first look can come too early to see it.
 */
export function useLaterLook(): LaterLook {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drop = (): void => clearTimeout(timer.current);
  const plan = (look: () => void, inMs = LATER_MS): void => {
    drop();
    timer.current = setTimeout(look, inMs);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return { plan, drop };
}
