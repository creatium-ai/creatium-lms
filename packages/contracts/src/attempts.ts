/**
 * For `keys`, where anybody can send new ones. They are looked through at each try, so more of them
 * would make every request wait.
 */
export const MOST_STRANGERS = 10_000;

export interface AttemptLimit {
  /** How many tries one key gets within `windowMs`. */
  most: number;
  windowMs: number;
  /** How many keys are counted at once, where anybody can send new ones. The oldest goes first. */
  keys?: number;
}

export interface AttemptCap {
  /** Counts one try. False when the key has used all of its tries for now. */
  take(key: string): boolean;
  /** Takes back a try that turned out not to count, so that only wrong ones do. */
  giveBack(key: string): void;
  /** How long until a key that has none left may try again. 0 when it has never tried. */
  waitMs(key: string): number;
  /** How many keys are being counted. */
  size(): number;
}

interface Counted {
  tries: number;
  /** When this key starts again, counted from its first try. */
  until: number;
}

/**
 * A few tries per key, then none until the time is over. Kept in this process: enough to stop one
 * link being hammered, and with several API instances each counts its own.
 */
export function attemptCap(limit: AttemptLimit, now: () => number = Date.now): AttemptCap {
  const counted = new Map<string, Counted>();
  const forgetOld = (at: number): void => {
    for (const [key, { until }] of counted) {
      if (until <= at) {
        counted.delete(key);
      }
    }
  };
  const makeRoom = (): void => {
    const [oldest] = counted.keys();
    if (oldest !== undefined && counted.size >= (limit.keys ?? Infinity)) {
      counted.delete(oldest);
    }
  };
  return {
    size: () => counted.size,
    waitMs: (key) => Math.max(0, (counted.get(key)?.until ?? 0) - now()),
    giveBack(key) {
      const held = counted.get(key);
      if (held) {
        counted.set(key, { ...held, tries: Math.max(0, held.tries - 1) });
      }
    },
    take(key) {
      const at = now();
      forgetOld(at);
      const held = counted.get(key) ?? { tries: 0, until: at + limit.windowMs };
      if (held.tries >= limit.most) {
        return false;
      }
      if (!counted.has(key)) {
        makeRoom();
      }
      counted.set(key, { ...held, tries: held.tries + 1 });
      return true;
    },
  };
}
