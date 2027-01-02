import { setImmediate } from 'node:timers/promises';
import { getTableName, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { keysOf, MOVED_TABLES, rowsOfCompany } from '../move/tables.js';
import { type Database } from '../sign-in.js';
import { GIVEN_TABLES } from './tables.js';
import { type GivenTable, type PersonKey, type PersonRow } from './types.js';

const ROWS = 200;

/** Takes the rows of one table, a few at a time. Every table comes, also one without rows. */
export type TakeRows = (given: GivenTable, rows: PersonRow[]) => Promise<void> | void;

/**
 * The rows of one person in one table. The company is asked for as well, by the rule that says
 * which rows go along when a company moves, so no slip in `whose` can reach another one.
 */
function rowsOfPerson(given: GivenTable, person: PersonKey): SQL {
  const { table, gives, reads = {}, whose } = given;
  const moved = MOVED_TABLES.find((one) => one.table === table) ?? { table, moves: [] };
  const names = [...new Set([...gives, ...Object.keys(reads)])];
  const wanted = names.map((name) => {
    const as = sql.identifier(name);
    return name in reads ? sql`${reads[name]} as ${as}` : sql`${table}.${as}`;
  });
  const keys = keysOf({ table, moves: [] }).map((key) => sql`${key}`);
  const order = given.time ? [sql`${given.time}`, ...keys] : keys;
  return sql`select ${sql.join(wanted, sql`, `)} from ${table}
    where (${rowsOfCompany(moved, person.organisationId)}) and (${whose(person)})
    order by ${sql.join(order, sql`, `)}`;
}

async function readTable(
  tx: Transaction,
  given: GivenTable,
  { person, email, take }: { person: PersonKey; email: string; take: TakeRows },
): Promise<void> {
  // A cursor, so a table is never in memory as a whole. As text: only Postgres reads the types.
  await tx.execute(sql`declare person_rows no scroll cursor for
    select row_to_json(one)::text as "row" from (${rowsOfPerson(given, person)}) as one`);
  const most = given.large ?? ROWS;
  for (let first = true, left = true; left; first = false) {
    const found = await rowsOf<{ row: string }>(
      tx,
      sql`fetch forward ${sql.raw(String(most))} from person_rows`,
    );
    left = found.length === most;
    if (first || found.length > 0) {
      const rows = found.map(({ row }) => JSON.parse(row) as PersonRow);
      if (given.large) {
        await setImmediate();
      }
      const { clean } = given;
      await take(given, clean ? rows.map((row) => clean(row, email)) : rows);
      // Cleaning and writing a batch can keep other requests waiting.
      await setImmediate();
    }
  }
  await tx.execute(sql`close person_rows`);
}

/**
 * Everything the list gives of one person, all as of one moment. `isOneself` only for somebody who
 * asks for their own: anybody else gets no word of what the person wrote for themselves.
 */
export async function readPersonData(
  db: Database,
  { isOneself, ...person }: PersonKey & { isOneself: boolean },
  take: TakeRows,
): Promise<void> {
  const given = GIVEN_TABLES.filter(({ onlyForOneself }) => isOneself || !onlyForOneself);
  await db.transaction(
    async (tx) => {
      await tx.execute(sql`set local timezone = 'UTC'`);
      const [found] = await rowsOf<{ email: string }>(
        tx,
        sql`select email from users
          where id = ${person.userId} and organisation_id = ${person.organisationId}`,
      );
      for (const one of found ? given : []) {
        const gives = isOneself
          ? one.gives
          : one.gives.filter((key) => !one.ownOnly?.includes(key));
        await readTable(tx, { ...one, gives }, { person, email: found.email, take });
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

/** The name of a table, for whoever shows the rows or tests the list. */
export const nameOfTable = ({ table }: Pick<GivenTable, 'table'>): string => getTableName(table);
