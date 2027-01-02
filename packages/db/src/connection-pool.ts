import pg, { type PoolClient, type PoolConfig } from 'pg';
import { type DatabaseLimits } from './database-limits.js';
import { outliveLostConnections, type OnLost } from './lost-connections.js';

/** The connections of a pool at the moment somebody went without one. */
export interface PoolUse {
  open: number;
  idle: number;
  waiting: number;
}
export type OnNoConnection = (reason: Error, use: PoolUse) => void;

export interface PoolOptions {
  limits?: DatabaseLimits;
  onLost?: OnLost;
  /** Told each time somebody went without a connection, which can be many times a second. */
  onNoConnection?: OnNoConnection;
}

/** None came free in time, or the database let nobody in. What was asked of it never started. */
class NoConnectionError extends Error {
  override readonly name = 'NoConnectionError';

  constructor(cause: Error) {
    super('no database connection', { cause });
  }
}

/** Whether work failed for want of a connection. Drizzle wraps it, so the causes are read too. */
export function hadNoConnection(err: unknown): boolean {
  let current = err;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    if (current instanceof NoConnectionError) {
      return true;
    }
    current = current.cause;
  }
  return false;
}

type Take = Parameters<pg.Pool['connect']>[0];

/** A pool that says in one way that there is no connection. pg has a message for each case. */
class TellingPool extends pg.Pool {
  constructor(
    config: PoolConfig,
    private readonly onNoConnection?: OnNoConnection,
  ) {
    super(config);
  }

  override connect(): Promise<PoolClient>;
  override connect(take: Take): void;
  override connect(take?: Take): Promise<PoolClient> | void {
    if (!take) {
      return super.connect().catch((err: Error) => {
        throw this.withoutConnection(err);
      });
    }
    super.connect((err, client, release) =>
      take(err && this.withoutConnection(err), client, release),
    );
  }

  private withoutConnection(reason: Error): NoConnectionError {
    const { totalCount: open, idleCount: idle, waitingCount: waiting } = this;
    this.onNoConnection?.(reason, { open, idle, waiting });
    return new NoConnectionError(reason);
  }
}

export function openPool(url: string, options: PoolOptions): pg.Pool {
  const { limits = {}, onLost, onNoConnection } = options;
  const config: PoolConfig = {
    connectionString: url,
    // A connection that nobody uses does not keep a process from ending.
    allowExitOnIdle: true,
    keepAlive: true,
    // Without a time of its own the system first asks after two hours.
    keepAliveInitialDelayMillis: 10_000,
    max: limits.poolSize,
    connectionTimeoutMillis: limits.connectionWaitMs,
    // Sent as the connection starts. Left out, nothing is sent: some poolers refuse it.
    statement_timeout: limits.statementLimitMs,
  };
  const pool = new TellingPool(config, onNoConnection);
  outliveLostConnections(pool, onLost);
  return pool;
}
