import type { Pool, PoolClient } from 'pg';

/** Told once for each connection that ended without being asked to. */
export type OnLost = (reason: Error) => void;

const survive = (): void => undefined;

/**
 * Keeps the process up when the database goes away, and the pool whole. A connection reports its
 * loss as an error event, and Node ends the process on one that nobody listens for. The pool
 * listens to idle connections only: a transaction between two statements has no listener either.
 *
 * A connection that breaks while in use goes back to the pool here. Drizzle sends `begin` before
 * its `try`, so when that fails it never gives the connection back, and ten of those would leave
 * every later query waiting forever.
 */
export function outliveLostConnections(pool: Pool, onLost: OnLost = survive): void {
  const inUse = new WeakSet<PoolClient>();
  pool.on('acquire', (client) => inUse.add(client));
  pool.on('release', (_reason, client) => inUse.delete(client));
  pool.on('error', survive);
  pool.on('connect', (client) => {
    // Postgres saying goodbye and the closed line can both be reported, so only the first is told.
    client.once('error', (reason) => {
      onLost(reason);
      if (inUse.has(client)) {
        client.release(reason);
        // Whoever was using it may still give it back, and the pool throws at a second time.
        client.release = survive;
      }
    });
    client.on('error', survive);
  });
}
