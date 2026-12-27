import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('is saved before the write that waits for it', async () => {
    await whileChanging(pg, named('First'), () => named('Second')(db));
    expect(await nameNow()).toBe('Second');
  });

  it('may have a transaction of its own when it is part of the one around it', async () => {
    const first: Change = (other) => inItsOwn(named('First'))(partOf(other));
    await whileChanging(pg, first, () => named('Second')(db));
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

  it('fails when what is done meanwhile saves it', async () => {
    const write = () => named('Second')(db);
    const meanwhile = inItsOwn(named('Meanwhile'));
    await expect(whileChanging(pg, named('First'), write, meanwhile)).rejects.toThrow('partOf');
  });

  it('leaves no open transaction behind when the change fails', async () => {
    const change: Change = async (other) => {
      await named('First')(other);
      throw new Error('refused');
    };
    await expect(whileChanging(pg, change, () => null)).rejects.toThrow('refused');
    const { rows } = await pg.pool.query(`select 1 from pg_stat_activity
      where datname = current_database() and backend_xid is not null`);
    expect(rows).toEqual([]);
  });
});
