/** The work begun for requests, whoever still waits for its answer. */
export interface RunningWork {
  /** Counts `work` until it ends, whichever way it ends. */
  follow: <T>(work: Promise<T>) => Promise<T>;
  /** Once none is left, with what was begun in the meantime. */
  ended: () => Promise<void>;
}

export function runningWork(): RunningWork {
  const running = new Set<Promise<unknown>>();
  return {
    follow(work) {
      const over = () => running.delete(work);
      running.add(work);
      work.then(over, over);
      return work;
    },
    async ended() {
      while (running.size > 0) {
        await Promise.allSettled(running);
      }
    },
  };
}
