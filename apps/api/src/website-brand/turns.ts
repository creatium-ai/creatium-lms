/** Too many websites are being read just now. */
export class TooBusy extends Error {}

export type InTurn = <T>(work: () => Promise<T>) => Promise<T>;

/** Does `atOnce` things at a time. `mostWaiting` more wait for their turn, and the rest is refused. */
export function turns(atOnce: number, mostWaiting: number): InTurn {
  let running = 0;
  const waiting: (() => void)[] = [];

  const come = async (): Promise<void> => {
    if (running < atOnce) {
      running += 1;
      return;
    }
    if (waiting.length >= mostWaiting) {
      throw new TooBusy();
    }
    // Whoever is done hands its place on, so `running` stays as it is.
    await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const leave = (): void => {
    const next = waiting.shift();
    if (next) {
      next();
    } else {
      running -= 1;
    }
  };

  return async (work) => {
    await come();
    try {
      return await work();
    } finally {
      leave();
    }
  };
}
