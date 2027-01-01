import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readInTime } from '../audit-log/time-limit.js';
import { createDb, faultOf, hadNoConnection, type Db } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
const WAIT_MS = 300;
const LIMIT_MS = 200;

/** How a piece of work ended, or that it had not after far longer than any limit here. */
const endOf = (work: Promise<unknown>): Promise<unknown> =>
  Promise.race([
    work.then(
      () => 'done',
      (error: unknown) => error,
    ),
    new Promise((resolve) => setTimeout(resolve, 2000, 'still waiting')),
  ]);

describe.skipIf(!url)('a pool whose only connection is busy', () => {
  const onNoConnection = vi.fn();
  let db: Db;
  let letGo: () => void;

  beforeEach(async () => {
    onNoConnection.mockClear();
    db = createDb(url, { onNoConnection, limits: { poolSize: 1, connectionWaitMs: WAIT_MS } });
    const held = await db.$client.connect();
    letGo = () => held.release();
  });
  afterEach(async () => {
    letGo();
    await db.$client.end();
  });

  it.each([
    ['a query', () => db.execute(sql`select 1`)],
    ['a transaction', () => db.transaction((tx) => tx.execute(sql`select 1`))],
  ])('fails %s once the wait is over, and says how full it was', async (_what, work) => {
    const end = await endOf(work());

    expect(end).toBeInstanceOf(Error);
    expect(hadNoConnection(end)).toBe(true);
    expect(onNoConnection).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      open: 1,
      idle: 0,
      waiting: 0,
    });
  });

  it('still serves whoever gets it in time', async () => {
    const asked = endOf(db.execute(sql`select 1`));
    setTimeout(letGo, WAIT_MS / 3);
    expect(await asked).toBe('done');
    expect(onNoConnection).not.toHaveBeenCalled();
    letGo = () => undefined;
  });
});

describe.skipIf(!url)('the limit on a statement', () => {
  let db: Db;

  beforeEach(() => {
    db = createDb(url, { limits: { statementLimitMs: LIMIT_MS } });
  });
  afterEach(() => db.$client.end());

  it('ends a statement that goes over it, and the connection is good for the next', async () => {
    const end = await endOf(db.execute(sql`select pg_sleep(1)`));
    expect(faultOf(end).code).toBe('57014');
    expect(hadNoConnection(end)).toBe(false);
    expect(await endOf(db.execute(sql`select 1`))).toBe('done');
  });

  it('gives way to the audit log, which has a limit of its own, longer or shorter', async () => {
    const sleep = (ms: number) => readInTime(db, ms, (tx) => tx.execute(sql`select pg_sleep(0.4)`));
    expect(await sleep(1500)).toMatchObject({ found: expect.anything() });
    expect(await sleep(50)).toBe('too_slow');

    const { rows } = await db.execute(sql`select current_setting('statement_timeout') as setting`);
    expect(rows).toEqual([{ setting: `${LIMIT_MS}ms` }]);
  });

  it('is not there unless it is asked for', async () => {
    const free = createDb(url);
    const { rows } = await free.execute(sql`show statement_timeout`);
    await free.$client.end();
    expect(rows).toEqual([{ statement_timeout: '0' }]);
  });
});

// A half-open connection looks idle for ever, as the database never says that it is gone.
it.skipIf(!url)('keeps asking whether the other end of a connection is still there', async () => {
  const keepAlive = vi.spyOn((await import('node:net')).Socket.prototype, 'setKeepAlive');
  const db = createDb(url);
  await db.execute(sql`select 1`);
  await db.$client.end();
  expect(keepAlive).toHaveBeenCalledExactlyOnceWith(true, 10_000);
  keepAlive.mockRestore();
});
