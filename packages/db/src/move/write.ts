import { and, eq, getTableName, isNotNull, sql, type SQL } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { organisations } from '../schema.js';
import { type MovedRow } from './read.js';
import { keysOf, MOVED_TABLES, movedTable } from './tables.js';
import { type MovedTable } from './types.js';

const list = (parts: SQL[]): SQL => sql.join(parts, sql`, `);
const named = (name: string): SQL => sql`${sql.identifier(name)}`;

/** The columns the rows have: all the same ones, and only those that move. */
function namesIn({ table, moves }: MovedTable, rows: readonly MovedRow[]): string[] {
  const names = Object.keys(rows[0]);
  const same = rows.every(
    (row) => Object.keys(row).length === names.length && names.every((name) => name in row),
  );
  if (!same || !names.every((name) => moves.includes(name))) {
    throw new Error(`These are not rows of ${getTableName(table)} that move`);
  }
  return names;
}

function requireCompany(rows: readonly MovedRow[], organisationId: string): void {
  if (rows.some((row) => 'organisation_id' in row && row.organisation_id !== organisationId)) {
    throw new Error('A row of another company was refused');
  }
}

/** The rows as a table, each value read back from its text into the type of its column. */
function given({ table }: MovedTable, names: readonly string[], rows: readonly MovedRow[]) {
  const types = new Map(getTableConfig(table).columns.map((c) => [c.name, c.getSQLType()]));
  const texts = list(names.map((name) => sql`${named(name)} text`));
  return {
    from: sql`json_to_recordset(${JSON.stringify(rows)}::json) as given (${texts})`,
    value: (name: string): SQL => sql`given.${named(name)}::${sql.raw(types.get(name) as string)}`,
  };
}

/**
 * Adding someone to a team, or a rule to a course, makes the database enroll people and start due
 * dates, an enrollment can send an email, and a completion gives a certificate or a badge. Here all
 * of it comes from the old LMS as it was, so these functions sit out this one write.
 * Only whoever owns the table can do that, and Postgres undoes it when the write fails.
 */
async function enrollingTriggers(tx: Transaction, table: string) {
  const found = await rowsOf<{ name: string }>(
    tx,
    sql`select t.tgname::text as name from pg_trigger t join pg_proc p on p.oid = t.tgfoid
      where t.tgrelid = ${`public.${table}`}::regclass and not t.tgisinternal
        and p.proname ~ '^(enrolment_rules|learning_paths|course_emails|course_certificates|badges)_'`,
  );
  const turn = async (state: 'enable' | 'disable') => {
    for (const { name } of found) {
      await tx.execute(sql`alter table ${named(table)} ${sql.raw(state)} trigger ${named(name)}`);
    }
  };
  return { off: () => turn('disable'), on: () => turn('enable') };
}

/** Held until the transaction ends. A company people use is open, so nothing is written to it. */
async function holdArriving(tx: Transaction, organisationId: string): Promise<void> {
  const [company] = await tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(and(eq(organisations.id, organisationId), isNotNull(organisations.closedAt)))
    .for('no key update');
  if (!company) {
    throw new Error('Rows are only written into a company that is arriving');
  }
}

/**
 * Whether this very page was written before. A page goes in as a whole or not at all, so finding
 * only some of its rows means that it is another page than the one that was written.
 */
async function isIn(tx: Transaction, moved: MovedTable, rows: readonly MovedRow[]) {
  const keys = keysOf(moved).map(({ name }) => name);
  const { from, value } = given(moved, keys, rows);
  const same = keys.map((name) => sql`present.${named(name)} = ${value(name)}`);
  const [{ found }] = await rowsOf<{ found: number }>(
    tx,
    sql`select count(*)::int as found from ${moved.table} present
      join ${from} on ${sql.join(same, sql` and `)}`,
  );
  if (found > 0 && found < rows.length) {
    throw new Error(`Only some of these rows of ${getTableName(moved.table)} are here already`);
  }
  return found > 0;
}

/**
 * Writes a page that `readMovedPage` gave. The tables come in the order of `movedTableNames`.
 * A page may be sent again, as when the answer to the first time was lost: it goes in once.
 */
export async function writeMovedPage(
  tx: Transaction,
  organisationId: string,
  table: string,
  rows: readonly MovedRow[],
): Promise<void> {
  const moved = movedTable(table);
  if (moved.table === organisations) {
    throw new Error('startMoveIn writes the company itself');
  }
  await holdArriving(tx, organisationId);
  if (rows.length === 0) {
    return;
  }
  const names = namesIn(moved, rows);
  requireCompany(rows, organisationId);
  if (await isIn(tx, moved, rows)) {
    return;
  }
  const { from, value } = given(moved, names, rows);
  const now = names.filter((name) => !moved.later?.includes(name));
  const triggers = await enrollingTriggers(tx, table);
  await triggers.off();
  await tx.execute(
    sql`insert into ${named(table)} (${list(now.map(named))})
      select ${list(now.map(value))} from ${from}`,
  );
  await triggers.on();
}

/** The tables to go through once more, with `tieMovedPage`, after all of them are written. */
export const tablesToTie = (): string[] =>
  MOVED_TABLES.filter(({ later }) => later).map(({ table }) => getTableName(table));

/** Fills in what a row could not point at yet when it was written. */
export async function tieMovedPage(
  tx: Transaction,
  organisationId: string,
  table: string,
  rows: readonly MovedRow[],
): Promise<void> {
  const moved = movedTable(table);
  await holdArriving(tx, organisationId);
  if (rows.length === 0 || !moved.later) {
    return;
  }
  const { from, value } = given(moved, namesIn(moved, rows), rows);
  const own = (name: string) => sql`${named(table)}.${named(name)}`;
  await tx.execute(
    sql`update ${named(table)}
      set ${list(moved.later.map((name) => sql`${named(name)} = ${value(name)}`))}
      from ${from} where ${own('id')} = ${value('id')} and ${own('organisation_id')} = ${organisationId}`,
  );
}

/**
 * The company's own row, which every other one needs. It is closed until the move is finished.
 * False when another company already uses its address.
 */
export async function writeArrivingCompany(tx: Transaction, row: MovedRow): Promise<boolean> {
  const moved = movedTable(getTableName(organisations));
  const names = namesIn(moved, [row]);
  const { from, value } = given(moved, names, [row]);
  const written = await rowsOf<{ id: string }>(
    tx,
    sql`insert into organisations (${list(names.map(named))}, closed_at)
      select ${list(names.map(value))}, now() from ${from}
      on conflict (slug) do nothing returning organisations.id::text as id`,
  );
  return written.length === 1;
}
