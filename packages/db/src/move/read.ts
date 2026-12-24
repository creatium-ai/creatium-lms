import { sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { keysOf, movedTable, rowsOfCompany } from './tables.js';
import { type MovedTable } from './types.js';

const ROWS = 500;

/** One row, each value as Postgres writes it out, so nothing is rounded or changed on the way. */
export type MovedRow = Record<string, string | null>;

export interface MovedPage {
  rows: MovedRow[];
  /** Pass it on for the next page. Null: this was the last one. */
  next: string[] | null;
}

/** Asked to go on from a place that a page of this table never ends at. */
export class NoSuchPlace extends Error {
  constructor(table: string) {
    super(`That is not a place in ${table}`);
  }
}

const orderOf = (moved: MovedTable): NonNullable<MovedTable['order']> =>
  moved.order ?? keysOf(moved).map((key) => ({ by: sql`${key}`, type: key.getSQLType() }));

const list = (parts: SQL[]): SQL => sql.join(parts, sql`, `);

function pageQuery(moved: MovedTable, organisationId: string, after: readonly string[] | null) {
  const { table, moves, atATime = ROWS } = moved;
  const order = orderOf(moved);
  const values = order.map(({ type }, i) => sql`${after?.[i]}::${sql.raw(type)}`);
  const from = list(order.map(({ by }) => by));
  const rest = after ? sql`and (${from}) > (${list(values)})` : sql``;
  const wanted = moves.map((name) => sql`${sql.identifier(name)}::text as ${sql.identifier(name)}`);
  const place = order.map(({ by }) => sql`(${by})::text`);
  return sql`select ${list(wanted)}, array[${list(place)}] as "place" from ${table}
    where (${rowsOfCompany(moved, organisationId)}) ${rest} order by ${from} limit ${atATime}`;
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
    throw new NoSuchPlace(table);
  }
  const found = await db.transaction(async (tx) => {
    // Another style writes a day as 03/04, and drops the parts of a second Postgres keeps.
    await tx.execute(sql`set local datestyle = 'ISO'`);
    return rowsOf<MovedRow & { place: string[] }>(tx, pageQuery(moved, organisationId, after));
  });
  const last = found.length === (moved.atATime ?? ROWS) ? found[found.length - 1] : undefined;
  return {
    rows: found.map(({ place: _place, ...row }) => row),
    next: last?.place ?? null,
  };
}
