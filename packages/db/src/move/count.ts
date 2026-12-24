import { getTableName, sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { MOVED_TABLES, rowsOfCompany } from './tables.js';
import { type MovedTable } from './types.js';

export type MovedCounts = Record<string, number>;

export async function countRows(
  db: Database,
  tables: readonly MovedTable[],
  organisationId: string,
): Promise<MovedCounts> {
  const counts = tables.map((moved): SQL => {
    const { table } = moved;
    return sql`select ${getTableName(table)}::text as "table", count(*)::int as "rows"
      from ${table} where ${rowsOfCompany(moved, organisationId)}`;
  });
  const found = await rowsOf<{ table: string; rows: number }>(
    db,
    sql.join(counts, sql` union all `),
  );
  return Object.fromEntries(found.map(({ table, rows }) => [table, rows]));
}

/** How many rows a company has in each table that moves, to compare the old LMS with the new. */
export const countMovedRows = (db: Database, organisationId: string): Promise<MovedCounts> =>
  countRows(db, MOVED_TABLES, organisationId);
