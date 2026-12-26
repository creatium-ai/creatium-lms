import { execFileSync } from 'node:child_process';
import { asc, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { endRestoredEmails } from '../../mail-queue/index.js';
import { emailSent } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { companyWithEmails, give, next, tenMinutesLater, waitingFor } from './world.js';

const url = process.env.TEST_POSTGRES_URL;
const { enrolments, mailQueue } = schema;

/** The version of `pg_dump` here, or 0. One that is older than the server refuses to read it. */
function dumpVersion(): number {
  try {
    return Number(/(\d+)/.exec(execFileSync('pg_dump', ['--version'], { encoding: 'utf8' }))?.[1]);
  } catch {
    return 0;
  }
}

async function serverVersion(): Promise<number> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query<{ v: string }>("select current_setting('server_version') v");
  await client.end();
  return parseInt(rows[0].v, 10);
}

// scripts/__tests__/backup-restore-test.sh checks the same with the images of an install.
const canDump = url !== undefined && dumpVersion() >= (await serverVersion());

let live: RealPostgres;
beforeAll(async () => {
  if (canDump) {
    live = await openRealPostgres(url, 'dumped');
  }
});
afterAll(() => live?.close());

/** What `scripts/backup.sh` and `scripts/restore.sh` do, into a database of another name. */
async function restored<T>(use: (db: TestDb) => Promise<T>): Promise<T> {
  const from = live.pool.options.connectionString!;
  const name = `restored_${crypto.randomUUID().replaceAll('-', '')}`;
  const to = Object.assign(new URL(from), { pathname: `/${name}` }).toString();
  const dump = execFileSync('pg_dump', ['--format=custom', from], { maxBuffer: 2 ** 28 });
  await live.db.execute(sql.raw(`create database "${name}"`));
  const pool = new pg.Pool({ connectionString: to });
  try {
    execFileSync('pg_restore', ['--exit-on-error', '--dbname', to], { input: dump });
    return await use(drizzle(pool, { schema }) as unknown as TestDb);
  } finally {
    await pool.end();
    await live.db.execute(sql.raw(`drop database "${name}" with (force)`));
  }
}

const queued = (db: TestDb) => db.select().from(mailQueue).orderBy(asc(mailQueue.id));

it.skipIf(!canDump)('a backup that is put back sends nothing by itself', async () => {
  const db = live.db as unknown as TestDb;
  const { org, someone } = await companyWithEmails(db);
  const other = await seedPerson(db, org, { status: 'active' });
  await endRestoredEmails(db);
  await give(db, org, someone);
  await tenMinutesLater(db, org);
  await emailSent(db, (await next(db))!);
  await give(db, org, other);
  await tenMinutesLater(db, org);
  const before = await queued(db);
  expect(before.map(({ state }) => state).sort()).toEqual(['sent', 'waiting']);

  await restored(async (copy) => {
    // The rows of enrolments went in, and no trigger answered.
    expect(await copy.select().from(enrolments)).toHaveLength(2);
    expect(await queued(copy)).toEqual(before);
    // It waited in the backup, and was sent since by the server that the backup is of.
    expect(await endRestoredEmails(copy)).toMatchObject([{ userId: other, failure: 'RESTORED' }]);
    await copy
      .update(mailQueue)
      .set({ sendAt: new Date(0) })
      .where(eq(mailQueue.state, 'waiting'));
    expect(await next(copy)).toBeUndefined();
    // From here on it works as before.
    const course = await give(copy, org, someone);
    expect(await endRestoredEmails(copy)).toEqual([]);
    expect(await waitingFor(copy, someone)).toEqual([course]);
  });
  // The server that was not touched still sends it.
  expect(await endRestoredEmails(db)).toEqual([]);
  expect(await next(db)).toMatchObject({ userId: other });
});
