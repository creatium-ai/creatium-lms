/** Too many websites are being read just now. */
export class TooBusy extends Error {}

/** `who`: at most one thing of theirs is done at a time, and one more waits. */
export type InTurn = <T>(who: unknown, work: () => Promise<T>) => Promise<T>;

interface Waiting {
  who: unknown;
  start: () => void;
}

/** Does `atOnce` things at a time. `mostWaiting` more wait for their turn, and the rest is refused. */
export function turns(atOnce: number, mostWaiting: number): InTurn {
  const running = new Set<unknown>();
  const waiting: Waiting[] = [];

  const come = async (who: unknown): Promise<void> => {
    if (running.size < atOnce && !running.has(who)) {
      running.add(who);
      return;
    }
    if (waiting.length >= mostWaiting || waiting.some((one) => one.who === who)) {
      throw new TooBusy();
    }
    await new Promise<void>((start) => waiting.push({ who, start }));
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

  return async (who, work) => {
    await come(who);
    try {
      return await work();
    } finally {
      leave(who);
    }
  };
}
