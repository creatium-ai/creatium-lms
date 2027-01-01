import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb, ping, type Db } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;

// The server ends one connection, as it ends all of them when it restarts.
describe.skipIf(!url)('a connection that the database ends', () => {
  const onLost = vi.fn();
  let db: Db;
  let server: Db;

  beforeAll(() => {
    db = createDb(url, { onLost });
    server = createDb(url);
  });

  afterAll(async () => {
    await db.$client.end();
    await server.$client.end();
  });

  async function endOwn(using: Pick<Db, 'execute'>): Promise<void> {
    onLost.mockClear();
    const { rows } = await using.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    await server.execute(sql`select pg_terminate_backend(${rows[0]?.pid}::int)`);
    await vi.waitFor(() => expect(onLost).toHaveBeenCalledOnce());
  }

  it('is replaced when it was idle', async () => {
    await endOwn(db);
    expect(await ping(db)).toBe(true);
  });

  it('fails the transaction that was using it, and nothing after that', async () => {
    const work = db.transaction(async (tx) => {
      await endOwn(tx);
      await tx.execute(sql`select 1`);
    });
    await expect(work).rejects.toThrow();
    expect(onLost).toHaveBeenCalledOnce();
    expect(await ping(db)).toBe(true);
  });

  it('comes back to the pool each time it is ended in the middle of a statement', async () => {
    onLost.mockClear();
    // As many as the pool holds: one that stayed out each time would leave none.
    for (let time = 1; time <= 10; time += 1) {
      const work = db.transaction(async (tx) => {
        const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
        const slow = tx.execute(sql`select pg_sleep(30)`);
        await Promise.all([
          slow,
          server.execute(sql`select pg_terminate_backend(${rows[0]?.pid}::int)`),
        ]);
      });
      await expect(work).rejects.toThrow();
      await vi.waitFor(() => expect(onLost).toHaveBeenCalledTimes(time));
    }
    expect(await ping(db)).toBe(true);
    expect(db.$client.totalCount).toBe(1);
  });
});
