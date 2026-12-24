import { type JWTVerifyGetKey } from 'jose';
import { webAddress } from '../../config.js';
import { toolKeys } from '../../lti/tool-keys.js';
import { THIS_MACHINE } from './launch-keys.js';

type Env = Readonly<Record<string, string | undefined>>;

const SENDERS_VAR = 'LAUNCH_RESULT_SENDERS';
const KEYS_PATH = '/.well-known/jwks.json';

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

/** Reads `LAUNCH_RESULT_SENDERS`. Errors name the setting and never hold its value. */
export function resultSenders(env: Env, fetchFn: typeof fetch = fetch): ResultSenders {
  const entries = (env[SENDERS_VAR] ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  const keysOf = toolKeys(fetchFn);
  return new Map(
    entries.map(senderOf).map(({ origin, jwksUrl }) => {
      return [origin, keysOf({ id: origin, jwksUrl, publicJwk: null })] as const;
    }),
  );
}

/** The same at start-up: a bad setting takes no scores rather than the whole API down. */
export function startResultSenders(env: Env, logError: (line: string) => void): ResultSenders {
  try {
    return resultSenders(env);
  } catch (err) {
    logError(`${(err as Error).message}. No coach, roleplay or assessment score is taken.`);
    return new Map();
  }
}
