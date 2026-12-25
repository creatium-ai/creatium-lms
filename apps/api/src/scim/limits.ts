import { ScimError } from './protocol.js';

const WINDOW_MS = 60_000;
/** Microsoft Entra ID asks for 25 requests a second from one company. This is twice as many. */
export const PER_TOKEN = 3000;
/** Tokens that were wrong, from one address. */
export const REFUSED_PER_ADDRESS = 60;

/** A directory waits this long and sends the request again. */
export class ScimTooMany extends ScimError {
  readonly retryAfter: string;
  constructor(waitMs: number) {
    super(429, undefined, 'Too many requests. Try again later');
    this.retryAfter = String(Math.ceil(waitMs / 1000));
  }
}

/** Counts per key in windows of a minute. Kept in this process, so each API instance has its own. */
function counter(most: number, now: () => number) {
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
  /** Before the token is looked up. `id` is the one it claims to be, if it looks like a token. */
  before(address: string, id: string | undefined): void;
  refused(address: string): void;
  accepted(id: string): void;
}

/**
 * Behind a proxy many directories can share one address. So wrong tokens stop only tokens that
 * have not worked here yet, never a directory that is already connected.
 */
export function scimLimits(
  { perToken = PER_TOKEN, refusedPerAddress = REFUSED_PER_ADDRESS } = {},
  now: () => number = Date.now,
): ScimLimits {
  const requests = counter(perToken, now);
  const wrong = counter(refusedPerAddress, now);
  const working = new Set<string>();
  return {
    before(address, id) {
      if (id !== undefined && working.has(id)) {
        requests.refuseOver(id);
      } else {
        wrong.refuseOver(address);
      }
    },
    refused: (address) => wrong.add(address),
    accepted(id) {
      working.add(id);
      // Again, for requests that arrived together.
      requests.refuseOver(id);
      requests.add(id);
    },
  };
}
