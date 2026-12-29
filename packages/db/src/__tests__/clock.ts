import { sql } from 'drizzle-orm';
import { type TestDb } from './test-db.js';

/**
 * Runs something while `now()` and `clock_timestamp()` are a time of the test's own. The schema
 * with them comes before the one with Postgres's own. For a database of one connection only, as `openTestDb` gives.
 */
export async function atTime<T>(db: TestDb, time: string, run: () => Promise<T>): Promise<T> {
  await db.execute(sql`create schema if not exists test_clock`);
  for (const clock of ['now', 'clock_timestamp']) {
    await db.execute(sql`create or replace function test_clock.${sql.raw(clock)}()
      returns timestamptz language sql stable as ${sql.raw(`'select ''${time}''::timestamptz'`)}`);
  }
  await db.execute(sql`set search_path to test_clock, public, pg_catalog`);
  try {
    return await run();
  } finally {
    await db.execute(sql`reset search_path`);
  }
}
