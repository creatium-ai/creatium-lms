import { setTimeout as sleep } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { organisations } from '../schema.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';
import { type Change, partOf, whileChanging } from './while-changing.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a change that is kept open while something else writes', () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'while_changing');
    db = pg.db as unknown as TestDb;
  }, 60_000);
  afterAll(() => pg.close());
  beforeEach(async () => {
    org = await seedOrganisation(db);
  });

  const named =
    (name: string): Change =>
    (on) =>
      on.update(organisations).set({ name }).where(eq(organisations.id, org));
  const inItsOwn =
    (change: Change): Change =>
    (on) =>
      on.transaction((tx) => change(tx as unknown as TestDb));
  const nameNow = async () =>
    (await pg.db.select().from(organisations).where(eq(organisations.id, org)))[0].name;
  /** Done meanwhile: the other write waits for this change, and for nothing else. */
  const holdsTheOther: Change = async (other) => {
    const { rows } = await other.execute(sql`select pg_blocking_pids(pid) as "waitsFor",
      array[pg_backend_pid()] as "change" from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].waitsFor).toEqual(rows[0].change);
  };

  it('is saved before the write that waits for it', async () => {
    await whileChanging(pg, named('First'), () => named('Second')(db), holdsTheOther);
    expect(await nameNow()).toBe('Second');
  });

  it('may have a transaction of its own when it is part of the one around it', async () => {
    const first: Change = (other) => inItsOwn(named('First'))(partOf(other));
    await whileChanging(pg, first, () => named('Second')(db), holdsTheOther);
    expect(await nameNow()).toBe('Second');
  });

  it('may have one inside its own too, with two calls of it', async () => {
    const twice: Change = (on) =>
      on.transaction(async (tx) => {
        await inItsOwn(named('One'))(tx as unknown as TestDb);
        await inItsOwn(named('First'))(tx as unknown as TestDb);
      });
    await whileChanging(
      pg,
      (other) => twice(partOf(other)),
      () => named('Second')(db),
      holdsTheOther,
    );
    expect(await nameNow()).toBe('Second');
  });

  const again: Change = async (other) => {
    await inItsOwn(named('First'))(other);
    await other.execute(sql`begin`);
    await named('Again')(other);
  };

  it.each<[string, Change]>([
    ['was saved by a transaction of its own', (other) => inItsOwn(named('First'))(other)],
    ['was saved, and another one was begun', again],
  ])('fails when it %s, and writes nothing', async (_what, change) => {
    const write = vi.fn(() => named('Second')(db));
    await expect(whileChanging(pg, change, write)).rejects.toThrow('partOf');
    expect(write).not.toHaveBeenCalled();
    expect(await nameNow()).toBe('First');
  });

  /** The errors that nobody waited for, while this test ran. */
  const unhandledNow = () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    onTestFinished(() => void process.off('unhandledRejection', unhandled));
    return unhandled;
  };
  const refuse: Change = async () => {
    throw new Error('refused');
  };

  it.each<[string, Change, string]>([
    ['saves it', inItsOwn(named('Meanwhile')), 'partOf'],
    ['fails', refuse, 'refused'],
  ])('fails when what is done meanwhile %s, once the other write is over', async (...row) => {
    const [, meanwhile, error] = row;
    const unhandled = unhandledNow();
    const isOver = vi.fn();
    const write = async () => {
      await named('Second')(db);
      await sleep(100);
      isOver();
      throw new Error('The other write');
    };
    await expect(whileChanging(pg, named('First'), write, meanwhile)).rejects.toThrow(error);
    expect(isOver).toHaveBeenCalledOnce();
    await sleep(0);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('gives the error of a write that fails at once when the change is saved', async () => {
    const unhandled = unhandledNow();
    const write = () => refuse(db);
    await expect(whileChanging(pg, named('First'), write, () => sleep(100))).rejects.toThrow(
      'refused',
    );
    expect(unhandled).not.toHaveBeenCalled();
    expect(await nameNow()).toBe('First');
  });

  it('leaves no open transaction behind when the change fails', async () => {
    const change: Change = async (other) => {
      await named('First')(other);
      await refuse(other);
    };
    await expect(whileChanging(pg, change, () => null)).rejects.toThrow('refused');
    // The connection is closed, not given back, and the server hears of it a moment later.
    await vi.waitFor(async () => {
      const { rows } = await pg.pool.query(`select 1 from pg_stat_activity
        where datname = current_database() and backend_xid is not null`);
      expect(rows).toEqual([]);
    }, 10_000);
  });
});
