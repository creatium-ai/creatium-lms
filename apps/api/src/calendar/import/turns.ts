import { setImmediate } from 'node:timers/promises';

/** Works through a list and lets other requests have their turn after every `atOnce` of it. */
export async function inTurns<T>(
  items: readonly T[],
  atOnce: number,
  work: (item: T) => void,
): Promise<void> {
  for (const [index, item] of items.entries()) {
    if (index > 0 && index % atOnce === 0) {
      await setImmediate();
    }
    work(item);
  }
}
