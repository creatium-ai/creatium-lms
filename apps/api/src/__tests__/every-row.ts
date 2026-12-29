import { sql } from 'drizzle-orm';
import { type World } from './world.js';

/**
 * How many rows each table holds and what is in them. The names come from the database, so a new
 * table is compared too.
 */
export async function everyRow({ db }: Pick<World, 'db'>): Promise<Record<string, string>> {
  const tables = await db.execute<{ name: string }>(sql`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`);
  const held: Record<string, string> = {};
  for (const { name } of tables.rows) {
    const { rows } = await db.execute<{ held: string }>(sql`
      select count(*) || ' ' || coalesce(md5(string_agg(t::text, ',' order by t::text)), '') as held
      from ${sql.identifier(name)} t`);
    held[name] = rows[0].held;
  }
  return held;
}

/** The tables that are not as they were. */
export const changedIn = (
  before: Record<string, string>,
  after: Record<string, string>,
): string[] => Object.keys(after).filter((name) => after[name] !== before[name]);
