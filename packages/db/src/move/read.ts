import { sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { keysOf, movedTable, rowsOfCompany } from './tables.js';
import { type MovedTable } from './types.js';

const ROWS = 500;
/** Where a row is in its table. No column may have this name: `session_dates` has a `place`. */
const PAGE_PLACE = '__page_place';
/** How many bytes the values of a page have together. One row that is larger goes alone. */
export const PAGE_BYTES = 4 * 1024 * 1024;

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

interface Page {
  moved: MovedTable;
  organisationId: string;
  after: readonly string[] | null;
}

/** The table from after the last place on, in the order of the pages. */
function rowsFrom({ moved, organisationId, after }: Page): SQL {
  const order = orderOf(moved);
  const values = order.map(({ type }, i) => sql`${after?.[i]}::${sql.raw(type)}`);
  const from = list(order.map(({ by }) => by));
  const rest = after ? sql`and (${from}) > (${list(values)})` : sql``;
  return sql`from ${moved.table}
    where (${rowsOfCompany(moved, organisationId)}) ${rest} order by ${from}`;
}

const sum = (parts: SQL[]): SQL => sql.join(parts, sql` + `);

/**
 * How many of the next rows a page takes, and how many it could have. Only the database looks at
 * the values. It first adds up what they take on disk, which it knows without reading them, so
 * the large ones after the end of the page are never opened.
 */
function sizeQuery(page: Page, most: number): SQL {
  const { moves } = page.moved;
  const order = orderOf(page.moved);
  const names = moves.map((name) => sql.identifier(name));
  const at = order.map((_, i) => sql.identifier(`place_${i}`));
  const places = order.map(({ by }, i) => sql`${by} as ${at[i]}`);
  const onDisk = sum(names.map((name) => sql`coalesce(pg_column_size(${name}), 0)`));
  const asText = sum(names.map((name) => sql`coalesce(octet_length(${name}::text), 0)::bigint`));
  const inOrder = list(at.map((name) => sql`${name}`));
  return sql`with near as (select ${list(names.map((n) => sql`${n}`))}, ${list(places)}
      ${rowsFrom(page)} limit ${most}),
    numbered as (select *, row_number() over (order by ${inOrder}) as nr,
      sum(${onDisk}) over (order by ${inOrder} rows unbounded preceding) - (${onDisk}) as before
      from near),
    measured as (select nr, sum(${asText}) over (order by nr) as upto
      from numbered where before < ${PAGE_BYTES})
    select (select count(*)::int from near) as "there",
      (select count(*)::int from measured where nr = 1 or upto <= ${PAGE_BYTES}) as "fit"`;
}

function pageQuery(page: Page, most: number): SQL {
  const wanted = page.moved.moves.map(
    (name) => sql`${sql.identifier(name)}::text as ${sql.identifier(name)}`,
  );
  const place = orderOf(page.moved).map(({ by }) => sql`(${by})::text`);
  return sql`select ${list(wanted)}, array[${list(place)}] as ${sql.identifier(PAGE_PLACE)}
    ${rowsFrom(page)} limit ${most}`;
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
  const page = { moved, organisationId, after };
  const most = moved.atATime ?? ROWS;
  return db.transaction(async (tx) => {
    // Another style writes a day as 03/04, and drops the parts of a second Postgres keeps.
    await tx.execute(sql`set local datestyle = 'ISO'`);
    const [{ there, fit }] = await rowsOf<{ there: number; fit: number }>(
      tx,
      sizeQuery(page, most),
    );
    const found = await rowsOf<MovedRow & { [PAGE_PLACE]: string[] }>(tx, pageQuery(page, fit));
    const more = there === most || fit < there;
    return {
      rows: found.map(({ [PAGE_PLACE]: _place, ...row }) => row),
      next: more ? found[found.length - 1][PAGE_PLACE] : null,
    };
  });
}
