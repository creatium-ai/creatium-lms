/** Too many websites are being read just now. */
export class TooBusy extends Error {}

/** There was too little time, so nothing found does not mean there is nothing. */
export class TookTooLong extends Error {}

/**
 * `who`: at most one thing of theirs is done at a time, and one more waits. When `gone` ends, it
 * waits no longer.
 */
export type InTurn = <T>(who: unknown, work: () => Promise<T>, gone?: AbortSignal) => Promise<T>;

interface Waiting {
  who: unknown;
  start: () => void;
}

/** Waits in the list until it is started, or until `gone` ends. */
function placeIn(waiting: Waiting[], who: unknown, gone?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const giveUp = () => {
      waiting.splice(waiting.indexOf(one), 1);
      reject(new TooBusy());
    };
    const start = () => {
      gone?.removeEventListener('abort', giveUp);
      resolve();
    };
    const one: Waiting = { who, start };
    waiting.push(one);
    gone?.addEventListener('abort', giveUp, { once: true });
  });
}

/** Does `atOnce` things at a time. `mostWaiting` more wait for their turn, and the rest is refused. */
export function turns(atOnce: number, mostWaiting: number): InTurn {
  const running = new Set<unknown>();
  const waiting: Waiting[] = [];

  const come = async (who: unknown, gone?: AbortSignal): Promise<void> => {
    if (gone?.aborted) {
      throw new TooBusy();
    }
    if (running.size < atOnce && !running.has(who)) {
      running.add(who);
      return;
    }
    if (waiting.length >= mostWaiting || waiting.some((one) => one.who === who)) {
      throw new TooBusy();
    }
    await placeIn(waiting, who, gone);
  };
  const leave = (who: unknown): void => {
    running.delete(who);
    const at = waiting.findIndex((one) => !running.has(one.who));
    if (at >= 0) {
      const [next] = waiting.splice(at, 1);
      running.add(next.who);
      next.start();
    }
  };

  return async (who, work, gone) => {
    await come(who, gone);
    try {
      return await work();
    } finally {
      leave(who);
    }
  };
}
