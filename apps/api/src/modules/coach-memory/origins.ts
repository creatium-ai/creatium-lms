import { webAddress } from '../../config.js';
import { THIS_MACHINE } from '../context/launch-keys.js';

const VAR = 'COACH_MEMORY_ORIGINS';

/** The sites of the install's own coaches and roleplays. Nothing is told to any other. */
export type CoachOrigins = ReadonlySet<string>;

function originOf(value: string): string {
  const { origin, protocol, hostname } = webAddress(VAR, value);
  const isSafe = protocol === 'https:' || THIS_MACHINE.has(hostname);
  if (origin !== value || !isSafe || hostname.includes('*')) {
    throw new Error(`${VAR} must name each site by its https origin, such as https://a.example`);
  }
  return origin;
}

/** Reads the setting. One that does not fit turns coach memory off, and is not repeated. */
export function coachOrigins(
  env: Readonly<Record<string, string | undefined>>,
  logError: (line: string) => void,
): CoachOrigins {
  const entries = (env[VAR] ?? '').split(',').map((entry) => entry.trim());
  try {
    return new Set(entries.filter(Boolean).map(originOf));
  } catch (err) {
    logError(`${(err as Error).message}. Coach memory is off.`);
    return new Set();
  }
}

export const isFrom = (origins: CoachOrigins, address: string): boolean =>
  URL.canParse(address) && origins.has(new URL(address).origin);
