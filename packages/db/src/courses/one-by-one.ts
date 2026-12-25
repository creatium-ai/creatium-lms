/** At most this many in one run of a clean-up. What is left waits for the next one. */
export const A_RUN = 500;

/** Told of one that could not be removed. It is tried again in the next run. */
export type OnFailed<T> = (one: T, error: unknown) => void;

/** Removes each on its own, so one that fails does not stop the others. Answers how many went. */
export async function oneByOne<T>(
  all: readonly T[],
  remove: (one: T) => Promise<boolean>,
  onFailed: OnFailed<T>,
): Promise<number> {
  let removed = 0;
  for (const one of all) {
    try {
      removed += (await remove(one)) ? 1 : 0;
    } catch (error) {
      onFailed(one, error);
    }
  }
  return removed;
}
