type Settings = Record<string, string | undefined>;

/** How much of the database one process may use. Without a limit nothing ends the waiting. */
export interface DatabaseLimits {
  poolSize?: number;
  connectionWaitMs?: number;
  statementLimitMs?: number;
}

const POOL_SIZE = 10;
/**
 * Less than the 8 seconds the web app waits for the API, so that the API's own answer still
 * arrives. Background jobs wait as long. A round that gets no connection ends, and the next one
 * comes by itself.
 */
const CONNECTION_WAIT_SECONDS = 5;

function wholeNumber(env: Settings, name: string, most: number): number | undefined {
  const given = env[name];
  if (!given) {
    return undefined;
  }
  const value = Number(given);
  if (!/^\d+$/.test(given) || value < 1 || value > most) {
    throw new Error(`${name} must be a whole number from 1 to ${most}, or left empty`);
  }
  return value;
}

/** What DB_POOL_SIZE, DB_CONNECTION_WAIT_SECONDS and DB_STATEMENT_LIMIT_SECONDS say. */
export function databaseLimits(env: Settings): DatabaseLimits {
  const wait = wholeNumber(env, 'DB_CONNECTION_WAIT_SECONDS', 300) ?? CONNECTION_WAIT_SECONDS;
  const statement = wholeNumber(env, 'DB_STATEMENT_LIMIT_SECONDS', 3600);
  return {
    poolSize: wholeNumber(env, 'DB_POOL_SIZE', 1000) ?? POOL_SIZE,
    connectionWaitMs: wait * 1000,
    statementLimitMs: statement && statement * 1000,
  };
}
