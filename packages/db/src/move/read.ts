import { getTableName, sql, type SQL } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { MOVED_TABLES } from './tables.js';
import { type MovedTable } from './types.js';

const ROWS = 500;

/** One row, each value as Postgres writes it out, so nothing is rounded or changed on the way. */
export type MovedRow = Record<string, string | null>;

export interface MovedPage {
  rows: MovedRow[];
  /** Pass it on for the next page. Null: this was the last one. */
  next: string[] | null;
}

/** The names of the tables to read, in the order they can be written in. */
export const movedTableNames = (): string[] => MOVED_TABLES.map(({ table }) => getTableName(table));

function movedTable(name: string): MovedTable {
  const found = MOVED_TABLES.find(({ table }) => getTableName(table) === name);
  if (!found) {
    throw new Error(`${name} is not a table that moves`);
  }
  return found;
}

function orderOf({ table, order }: MovedTable): NonNullable<MovedTable['order']> {
  const { columns, primaryKeys } = getTableConfig(table);
  // By name: what a key of several columns lists are not the columns themselves, and asking those
  // for their type never ends.
  const keys = primaryKeys[0]
    ? primaryKeys[0].columns.flatMap(({ name }) => columns.filter((c) => c.name === name))
    : columns.filter((column) => column.primary);
  return order ?? keys.map((key) => ({ by: sql`${key}`, type: key.getSQLType() }));
}

const list = (parts: SQL[]): SQL => sql.join(parts, sql`, `);

function pageQuery(moved: MovedTable, organisationId: string, after: readonly string[] | null) {
  const { table, moves, whose, atATime = ROWS } = moved;
  const order = orderOf(moved);
  const mine = whose?.(organisationId) ?? sql`organisation_id = ${organisationId}`;
  const values = order.map(({ type }, i) => sql`${after?.[i]}::${sql.raw(type)}`);
  const from = list(order.map(({ by }) => by));
  const rest = after ? sql`and (${from}) > (${list(values)})` : sql``;
  const wanted = moves.map((name) => sql`${sql.identifier(name)}::text as ${sql.identifier(name)}`);
  const place = order.map(({ by }) => sql`(${by})::text`);
  return sql`select ${list(wanted)}, array[${list(place)}] as "place" from ${table}
    where (${mine}) ${rest} order by ${from} limit ${atATime}`;
}

/**
 * One page of one company's rows in one table. Only tables that move, and only their columns that
 * do, are ever read. The company has to be the one the server found, never one a request named.
 */
export async function readMovedPage(
  db: Database,
  organisationId: string,
  table: string,
  after: readonly string[] | null = null,
): Promise<MovedPage> {
  const moved = movedTable(table);
  if (after && after.length !== orderOf(moved).length) {
    throw new Error(`That is not a place in ${table}`);
  }
  const found = await rowsOf<MovedRow & { place: string[] }>(
    db,
    pageQuery(moved, organisationId, after),
  );
  const last = found.length === (moved.atATime ?? ROWS) ? found[found.length - 1] : undefined;
  return {
    rows: found.map(({ place: _place, ...row }) => row),
    next: last?.place ?? null,
  };
}
