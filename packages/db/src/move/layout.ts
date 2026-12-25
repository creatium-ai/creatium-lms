import { createHash } from 'node:crypto';
import { getTableName } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { MOVED_TABLES } from './tables.js';

/**
 * A short name for the tables and columns that move, with their types. Two LMSs with the same one
 * can copy from each other. With different ones, one of them is a newer version.
 */
export function movedLayout(): string {
  const layout = MOVED_TABLES.map(({ table, moves }) => {
    const types = new Map(getTableConfig(table).columns.map((c) => [c.name, c.getSQLType()]));
    return [getTableName(table), ...moves.map((name) => `${name} ${types.get(name)}`)];
  });
  return createHash('sha256').update(JSON.stringify(layout)).digest('hex').slice(0, 16);
}
