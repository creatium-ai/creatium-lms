import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { type MigrationMeta, readMigrationFiles } from 'drizzle-orm/migrator';
import type { Pool, PoolClient } from 'pg';

const MARKER = '-- open-lms:online-index';
const REMOVED_INDEX = 'course_items_removed';
const DEFINITION = 'ON public.course_items USING btree (removed_at) WHERE (removed_at IS NOT NULL)';
const INDEX_SQL =
  'CREATE INDEX "course_items_removed" ON "course_items" USING btree ("removed_at") WHERE "course_items"."removed_at" is not null;';
const TIMEOUT = "SET lock_timeout = '5s'";
const MIGRATION_LOCK = 'pg_try_advisory_lock(70681, 8730)';

type HistorySchema = 'drizzle' | 'public';

/**
 * Apply a journal containing the opted-in index on a dedicated connection. The lock spans the
 * ordinary transactions and the online DDL, which PostgreSQL requires to run outside them.
 */
export async function migrateOnlineIndex(
  pool: Pool,
  migrationsFolder: string,
  historySchema: HistorySchema,
): Promise<boolean> {
  const migrations = readMigrationFiles({ migrationsFolder });
  const marked = migrations.filter(({ sql }) => sql.some((text) => text.includes(MARKER)));
  if (marked.length === 0) {
    return false;
  }
  const [online] = marked;
  if (marked.length !== 1 || !isSupported(online)) {
    throw new Error('Unexpected online index migration SQL');
  }
  if (
    migrations.some((entry, i) => i > 0 && entry.folderMillis <= migrations[i - 1].folderMillis)
  ) {
    throw new Error('Online index migration requires a strictly ordered journal');
  }

  if (typeof pool?.connect !== 'function') {
    throw new Error('Online index migration requires a node-postgres pool');
  }
  const client = await pool.connect();
  const history = `${historySchema}.__drizzle_migrations`;
  try {
    await acquireMigrationLock(client);
    await ensureHistory(client, history, historySchema);
    const lastRun = await checkHistory(client, history, online);
    if (lastRun >= online.folderMillis) {
      return false;
    }
    await applyPending(client, history, migrations, online, lastRun);
    return true;
  } finally {
    // Discard this session even on failure. This also releases its advisory lock and settings.
    client.release(true);
  }
}

async function ensureHistory(
  client: PoolClient,
  history: string,
  historySchema: HistorySchema,
): Promise<void> {
  if (historySchema === 'drizzle') {
    await client.query('CREATE SCHEMA IF NOT EXISTS drizzle');
  }
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${history} (
      id serial primary key, hash text not null, created_at bigint
    )
  `);
}

async function acquireMigrationLock(client: PoolClient): Promise<void> {
  const deadline = Date.now() + 60_000;
  do {
    const result = await client.query<{ acquired: boolean }>(
      `SELECT ${MIGRATION_LOCK} AS acquired`,
    );
    if (result.rows[0].acquired) {
      return;
    }
    // A blocking advisory-lock query can hold a virtual transaction the online build waits on.
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error('Another migration runner still holds the online index lock');
}

async function applyPending(
  client: PoolClient,
  history: string,
  migrations: MigrationMeta[],
  online: MigrationMeta,
  lastRun: number,
): Promise<void> {
  const pending = migrations.filter((entry) => entry.folderMillis > lastRun);
  await applyBatch(
    client,
    history,
    pending.filter((entry) => entry.folderMillis < online.folderMillis),
  );
  await ensureIndex(client);
  await client.query('RESET lock_timeout');
  await recordMigration(client, history, online);
  await applyBatch(
    client,
    history,
    pending.filter((entry) => entry.folderMillis > online.folderMillis),
  );
}

function isSupported(migration: MigrationMeta): boolean {
  const [before, index, after] = migration.sql.map((text) => text.trim());
  return (
    migration.sql.length === 3 &&
    before.split(/\r?\n/)[0] === `${MARKER} ${REMOVED_INDEX}` &&
    before
      .split(/\r?\n/)
      .filter((line) => !line.startsWith('--'))
      .join('\n') === "SET LOCAL lock_timeout = '5s';" &&
    index === INDEX_SQL &&
    after === 'SET LOCAL lock_timeout TO DEFAULT;'
  );
}

async function checkHistory(
  client: PoolClient,
  history: string,
  online: MigrationMeta,
): Promise<number> {
  const latest = await client.query<{ created_at: string }>(
    `SELECT created_at FROM ${history} ORDER BY created_at DESC LIMIT 1`,
  );
  const lastRun = Number(latest.rows[0]?.created_at ?? 0);
  if (lastRun >= online.folderMillis) {
    const applied = await client.query<{ hash: string }>(
      `SELECT hash FROM ${history} WHERE created_at = $1`,
      [online.folderMillis],
    );
    if (applied.rows.length !== 1 || !matchesHistoryHash(online, applied.rows[0].hash)) {
      throw new Error('Online index migration journal entry is missing or does not match');
    }
  }
  return lastRun;
}

function matchesHistoryHash(migration: MigrationMeta, appliedHash: string): boolean {
  const text = migration.sql.join('--> statement-breakpoint').replace(/\r\n/g, '\n');
  const sha256 = (content: string) => createHash('sha256').update(content).digest('hex');
  return (
    appliedHash === migration.hash ||
    appliedHash === sha256(text) ||
    appliedHash === sha256(text.replace(/\n/g, '\r\n'))
  );
}

async function applyBatch(
  client: PoolClient,
  history: string,
  migrations: MigrationMeta[],
): Promise<void> {
  if (!migrations.length) {
    return;
  }
  await client.query('BEGIN');
  try {
    for (const migration of migrations) {
      for (const statement of migration.sql) {
        await client.query(statement);
      }
      await recordMigration(client, history, migration);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function recordMigration(
  client: PoolClient,
  history: string,
  migration: MigrationMeta,
): Promise<void> {
  await client.query(`INSERT INTO ${history} (hash, created_at) VALUES ($1, $2)`, [
    migration.hash,
    migration.folderMillis,
  ]);
}

async function ensureIndex(client: PoolClient): Promise<void> {
  await client.query(TIMEOUT);
  const current = await findIndex(client);
  if (current?.ready) {
    return;
  }
  if (current) {
    await client.query(`DROP INDEX CONCURRENTLY public.${REMOVED_INDEX}`);
  }
  await client.query(`CREATE INDEX CONCURRENTLY ${REMOVED_INDEX} ${DEFINITION}`);
  if (!(await findIndex(client))?.ready) {
    throw new Error('Online index is not ready');
  }
}

async function findIndex(client: PoolClient): Promise<{ ready: boolean } | undefined> {
  const index = await client.query<{ definition: string | null; ready: boolean }>(
    `SELECT pg_get_indexdef(object.oid) AS definition, i.indisready AND i.indisvalid AS ready
     FROM pg_class object LEFT JOIN pg_index i ON i.indexrelid = object.oid
     WHERE object.oid = to_regclass($1)`,
    [`public.${REMOVED_INDEX}`],
  );
  const found = index.rows[0];
  if (found && found.definition !== `CREATE INDEX ${REMOVED_INDEX} ${DEFINITION}`) {
    throw new Error('An unrelated object uses the online index name');
  }
  return found;
}
