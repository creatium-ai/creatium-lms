import { setTimeout as sleep } from 'node:timers/promises';
import { OldLmsTrouble } from './old-lms.js';

const LONGEST_WAIT_MS = 60_000;

export interface Patience {
  /** Stops the waiting: the move was canceled, or this server is going down. */
  signal: AbortSignal;
  /** Called before each wait, so that somebody can see that the copy is not getting on. */
  onWait: (reason: unknown) => void;
  firstWaitMs?: number;
}

/** Trouble that lasts this long without getting any further does not pass by itself. */
export interface Enough {
  afterMs: number;
  /** How far it got. While this changes, the time starts again. */
  at?: () => unknown;
}

const passes = (err: unknown): boolean => err instanceof OldLmsTrouble && err.trouble === 'later';

/** Asked after each failure. The time starts with the first one, as a large file may take long. */
function stuck({ afterMs, at }: Enough = { afterMs: Infinity }): () => boolean {
  let since: number | undefined;
  let reached: unknown;
  return () => {
    const now = at?.();
    if (since === undefined || now !== reached) {
      since = Date.now();
      reached = now;
    }
    return Date.now() - since >= afterMs;
  };
}

/**
 * Asks again for as long as the trouble may pass, with a longer wait each time, up to a minute.
 * This ends by itself: after its time limit the old LMS answers that the move is over. With
 * `enough` it ends before that, and throws the last trouble.
 */
export async function patiently<T>(
  ask: () => Promise<T>,
  { signal, onWait, firstWaitMs = 1000 }: Patience,
  enough?: Enough,
): Promise<T> {
  const isEnough = stuck(enough);
  for (let wait = firstWaitMs; ; wait = Math.min(wait * 2, LONGEST_WAIT_MS)) {
    signal.throwIfAborted();
    try {
      return await ask();
    } catch (err) {
      if (signal.aborted || !passes(err) || isEnough()) {
        throw err;
      }
      onWait(err);
    }
    await sleep(wait, undefined, { signal });
  }
}
