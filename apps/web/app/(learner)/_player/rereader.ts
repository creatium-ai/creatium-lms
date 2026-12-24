/** Decides when a course is read again while its content works on it, and never too often. */
export interface Rereader {
  /** Reads within this time. Asking again before it has read changes nothing, unless sooner. */
  within(ms: number): void;
  /** Reads now, unless an answer is still on its way: the next time is soon enough. */
  poll(): void;
  /** Reads after the content was closed, and once more for a save that took longer. */
  settle(): void;
  stop(): void;
}

const SETTLE_MS = [1000, 4000];

/** One read at a time. One asked for meanwhile starts after it, as its answer may be too old. */
function oneAtATime(read: () => Promise<unknown>) {
  let reading = false;
  let wanted = false;
  const start = (): void => {
    if (reading) {
      wanted = true;
      return;
    }
    reading = true;
    void read().then(done, done);
  };
  const done = (): void => {
    reading = false;
    if (wanted) {
      wanted = false;
      start();
    }
  };
  return { start, isReading: () => reading, forget: () => void (wanted = false) };
}

export function rereader(read: () => Promise<unknown>): Rereader {
  const { start, isReading, forget } = oneAtATime(read);
  const settling = new Set<ReturnType<typeof setTimeout>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let due = Number.POSITIVE_INFINITY;
  const within = (ms: number): void => {
    const at = Date.now() + ms;
    if (at >= due) {
      return;
    }
    clearTimeout(timer);
    due = at;
    timer = setTimeout(() => {
      due = Number.POSITIVE_INFINITY;
      start();
    }, ms);
  };
  return {
    within,
    poll: () => (isReading() ? undefined : within(0)),
    settle() {
      SETTLE_MS.forEach((ms) => settling.add(setTimeout(start, ms)));
    },
    stop() {
      forget();
      clearTimeout(timer);
      settling.forEach((one) => clearTimeout(one));
      settling.clear();
      due = Number.POSITIVE_INFINITY;
    },
  };
}
