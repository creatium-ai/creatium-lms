import type { Pool } from 'pg';

/** Told once for each connection that ended without being asked to. */
export type OnLost = (reason: Error) => void;

const survive = (): void => undefined;

/**
 * Keeps the process up when the database goes away. Node ends it when nobody listens for a lost
 * connection. The pool speaks for the idle ones only, and one in use has nobody but itself: a
 * transaction between two statements. The query under way still fails, and the pool opens a new
 * connection for the next one.
 */
export function outliveLostConnections(pool: Pool, onLost: OnLost = survive): void {
  pool.on('error', survive);
  pool.on('connect', (client) => {
    // Postgres saying goodbye and the closed line can both be reported, so only the first is told.
    client.once('error', onLost);
    client.on('error', survive);
  });
}
