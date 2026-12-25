import { type JWTVerifyGetKey } from 'jose';
import { webAddress } from '../../config.js';
import { type Fetch } from '../../lti/tool-fetch.js';
import { toolKeys } from '../../lti/tool-keys.js';
import { THIS_MACHINE } from './launch-keys.js';

type Env = Readonly<Record<string, string | undefined>>;

const SENDERS_VAR = 'LAUNCH_RESULT_SENDERS';
const KEYS_PATH = '/.well-known/jwks.json';
/** The least time between two reads of a site's keys for a new key id. */
export const UNKNOWN_KEY_MS = 60_000;
/** The least time between any two reads of a site's keys. */
export const PAUSE_MS = 10_000;

/** The sites whose own server may sign results: the origin a learner opens, and its keys. */
export type ResultSenders = ReadonlyMap<string, JWTVerifyGetKey>;

// Anyone who could change the keys on the way could sign any score.
function safeAddress(value: string): URL {
  const url = webAddress(SENDERS_VAR, value);
  if (url.protocol !== 'https:' && !THIS_MACHINE.has(url.hostname)) {
    throw new Error(`${SENDERS_VAR} must hold https addresses only, unless they are localhost`);
  }
  return url;
}

function originOf(value: string): string {
  const { origin } = safeAddress(value);
  if (origin !== value) {
    throw new Error(`${SENDERS_VAR} must name each site by its origin, such as https://a.example`);
  }
  return origin;
}

// `origin`, or `origin=address of its keys` when another server signs for that site.
function senderOf(entry: string): { origin: string; jwksUrl: string } {
  const at = entry.indexOf('=');
  const origin = originOf(at === -1 ? entry : entry.slice(0, at).trim());
  const jwksUrl = at === -1 ? `${origin}${KEYS_PATH}` : entry.slice(at + 1).trim();
  return { origin, jwksUrl: safeAddress(jwksUrl).href };
}

/** Reads a set of keys at most once in `PAUSE_MS`. */
function paced(fetchFn: Fetch): Fetch {
  let startedAt = -Infinity;
  return async (url, init) => {
    const now = Date.now();
    if (now - startedAt < PAUSE_MS) {
      throw new Error('the keys of the sender were asked for a moment ago');
    }
    startedAt = now;
    return fetchFn(url, init);
  };
}

/** Reads `LAUNCH_RESULT_SENDERS`. Errors name the setting and never hold its value. */
export function resultSenders(env: Env, fetchFn: Fetch = fetch): ResultSenders {
  const entries = (env[SENDERS_VAR] ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return new Map(
    entries.map(senderOf).map(({ origin, jwksUrl }) => {
      const keysOf = toolKeys(paced(fetchFn), UNKNOWN_KEY_MS);
      return [origin, keysOf({ id: origin, jwksUrl, publicJwk: null })] as const;
    }),
  );
}

const NOT_TAKEN = 'No coach, roleplay or assessment score is taken.';

/**
 * The same at start-up: a bad setting takes no scores rather than the whole API down. So does one
 * without the key that signs launches (`canSign`), because no result could be for one.
 */
export function startResultSenders(
  env: Env,
  canSign: boolean,
  logError: (line: string) => void,
): ResultSenders {
  try {
    const senders = resultSenders(env);
    if (senders.size > 0 && !canSign) {
      logError(`${SENDERS_VAR} needs a working CONTEXT_LAUNCH_SIGNING_KEY. ${NOT_TAKEN}`);
    }
    return senders;
  } catch (err) {
    logError(`${(err as Error).message}. ${NOT_TAKEN}`);
    return new Map();
  }
}
