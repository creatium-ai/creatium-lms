import { networkOf } from '../http/network-of.js';
import { ScimError } from './protocol.js';

const WINDOW_MS = 60_000;
/** Microsoft Entra ID asks for 25 requests a second from one company. This is twice as many. */
export const PER_TOKEN = 3000;
/** Wrong tokens, from one address or for one token. */
export const REFUSED = 60;

/** A directory waits this long and sends the request again. */
export class ScimTooMany extends ScimError {
  readonly retryAfter: string;
  constructor(waitMs: number) {
    super(429, undefined, 'Too many requests. Try again later');
    this.retryAfter = String(Math.ceil(waitMs / 1000));
  }
}

/** Counts per key in windows of a minute. Kept in this process, so each API instance has its own. */
export function counter(most: number, now: () => number) {
  const windows = new Map<string, { count: number; until: number }>();
  let sweepAt = 0;
  const sweep = (at: number) => {
    if (at < sweepAt) {
      return;
    }
    sweepAt = at + WINDOW_MS;
    for (const [key, { until }] of windows) {
      if (until <= at) {
        windows.delete(key);
      }
    }
  };
  const open = (key: string) => {
    const window = windows.get(key);
    return window && window.until > now() ? window : undefined;
  };
  return {
    size: () => windows.size,
    refuseOver(key: string): void {
      const window = open(key);
      if (window && window.count >= most) {
        throw new ScimTooMany(window.until - now());
      }
    },
    add(key: string): void {
      sweep(now());
      const window = open(key) ?? { count: 0, until: now() + WINDOW_MS };
      windows.set(key, { ...window, count: window.count + 1 });
    },
  };
}

export interface ScimLimits {
  /** Before a token is looked up. `id` is the one it claims to be, if it looks like a token. */
  before(address: string, id: string | undefined): void;
  /** After a wrong one. Throws in place of the usual answer once there were too many. */
  refused(address: string, id: string | undefined): void;
  accepted(id: string): void;
}

/**
 * Behind a proxy many directories can share one address. So whatever looks like a token is always
 * looked up: the right one goes through, however many wrong ones came before it.
 */
export function scimLimits(
  { perToken = PER_TOKEN, refused = REFUSED } = {},
  // Not the time of day, which can be set back.
  now: () => number = () => performance.now(),
): ScimLimits {
  const requests = counter(perToken, now);
  const wrongFrom = counter(refused, now);
  const wrongFor = counter(refused, now);
  return {
    before(address, id) {
      if (id === undefined) {
        wrongFrom.refuseOver(networkOf(address));
      } else {
        requests.refuseOver(id);
      }
    },
    refused(address, id) {
      const network = networkOf(address);
      wrongFrom.refuseOver(network);
      if (id !== undefined) {
        wrongFor.refuseOver(id);
        wrongFor.add(id);
      }
      wrongFrom.add(network);
    },
    accepted(id) {
      // Again, for requests that arrived together.
      requests.refuseOver(id);
      requests.add(id);
    },
  };
}
