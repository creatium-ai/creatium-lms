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

const passes = (err: unknown): boolean => err instanceof OldLmsTrouble && err.trouble === 'later';

/**
 * Asks again for as long as the trouble may pass, with a longer wait each time, up to a minute.
 * This ends by itself: after its time limit the old LMS answers that the move is over.
 */
export async function patiently<T>(
  ask: () => Promise<T>,
  { signal, onWait, firstWaitMs = 1000 }: Patience,
): Promise<T> {
  for (let wait = firstWaitMs; ; wait = Math.min(wait * 2, LONGEST_WAIT_MS)) {
    signal.throwIfAborted();
    try {
      return await ask();
    } catch (err) {
      if (signal.aborted || !passes(err)) {
        throw err;
      }
      onWait(err);
    }
    await sleep(wait, undefined, { signal });
  }
}
