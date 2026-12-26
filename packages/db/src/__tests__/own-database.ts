import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as schema from '../schema.js';
import { dropOnceFree } from './real-postgres.js';
import { MIGRATIONS_FOLDER } from './test-db.js';

export interface OwnDatabase {
  /** Where the new database is, migrated to the latest. */
  url: string;
  drop: () => Promise<void>;
}

/**
 * A database of its own on the test server, migrated. Files run at once, and the migrator takes no
 * lock, so two files migrating one database would both apply the first migration.
 */
export async function openOwnDatabase(serverUrl: string, prefix: string): Promise<OwnDatabase> {
  const name = `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
  const server = new pg.Pool({ connectionString: serverUrl, max: 1 });
  await server.query(`create database "${name}"`);
  const own = new URL(serverUrl);
  own.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: own.toString(), max: 1 });
  await migrate(drizzle(pool, { schema }), { migrationsFolder: MIGRATIONS_FOLDER });
  await pool.end();
  const drop = async () => {
    await dropOnceFree(server, name);
    await server.end();
  };
  return { url: own.toString(), drop };
}
