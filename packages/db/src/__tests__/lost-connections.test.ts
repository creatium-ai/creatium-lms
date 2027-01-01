import { EventEmitter } from 'node:events';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb, ping, type Db } from '../index.js';
import { openCutPostgres, type CutPostgres } from './cut-postgres.js';

const NOWHERE = 'postgres://lms:not-a-password@127.0.0.1:1/lms';
const LOST = new Error('terminating connection due to administrator command');
// As many as the pool holds.
const TIMES = 10;

describe('a lost connection', () => {
  it('is outlived when it was idle', () => {
    const { $client: pool } = createDb(NOWHERE);
    expect(() => pool.emit('error', LOST)).not.toThrow();
  });

  it('is outlived when it was in use, and told once', () => {
    const onLost = vi.fn();
    const { $client: pool } = createDb(NOWHERE, onLost);
    const inUse = new EventEmitter();
    pool.emit('connect', inUse);

    expect(() => inUse.emit('error', LOST)).not.toThrow();
    expect(() => inUse.emit('error', new Error('Connection terminated'))).not.toThrow();
    expect(onLost.mock.calls).toEqual([[LOST]]);
  });

  it('makes the database count as away while it does not answer', async () => {
    expect(await ping(createDb(NOWHERE))).toBe(false);
  });
});

describe('the pool', () => {
  const onLost = vi.fn();
  let postgres: CutPostgres;
  let db: Db;

  beforeEach(async () => {
    onLost.mockClear();
    postgres = await openCutPostgres();
    db = createDb(postgres.url, onLost);
  });

  // The database goes first: a pool that never got a connection back would wait here forever.
  afterEach(async () => {
    await postgres.close();
    void db.$client.end();
  });

  const work = (): Promise<unknown> => db.transaction((tx) => tx.execute(sql`select 2`));

  async function expectAnswer(): Promise<void> {
    const late = new Promise((resolve) => setTimeout(resolve, 3000, 'no answer'));
    expect(await Promise.race([ping(db), late])).toBe(true);
  }

  it.each(['begin', 'select 2', 'commit'])(
    'gets every connection back that breaks during %s',
    async (statement) => {
      postgres.cutAt(statement);
      for (let time = 0; time < TIMES; time += 1) {
        await expect(work()).rejects.toThrow();
      }
      postgres.cutAt(null);

      await expectAnswer();
      expect(onLost).toHaveBeenCalledTimes(TIMES);
      expect(db.$client.totalCount).toBe(1);
      await expect(work()).resolves.toBeDefined();
    },
  );

  it('tells a new connection first that nothing is compiled, and outlives its loss then', async () => {
    postgres.cutAt('set jit = off');
    expect(await ping(db)).toBe(false);
    postgres.cutAt(null);
    await expectAnswer();
    expect(db.$client.totalCount).toBe(1);
  });

  it('gets them back when all of them break at once, also with others waiting', async () => {
    postgres.cutAt('begin');
    const all = await Promise.allSettled(Array.from({ length: TIMES * 3 }, work));
    postgres.cutAt(null);

    expect(all.every(({ status }) => status === 'rejected')).toBe(true);
    await expectAnswer();
    expect(db.$client.waitingCount).toBe(0);
  });

  it('replaces one that breaks while idle', async () => {
    await expectAnswer();
    postgres.cutAll();
    await vi.waitFor(() => expect(onLost).toHaveBeenCalledOnce());

    expect(db.$client.totalCount).toBe(0);
    await expectAnswer();
  });

  it('keeps using a healthy one, and adds nothing to it', async () => {
    const seen = new Set<EventEmitter>();
    const returned = vi.fn();
    db.$client.on('acquire', (client) => seen.add(client));
    db.$client.on('release', returned);
    await work();
    const [client] = seen;
    const listeners = client?.listenerCount('error');
    for (let time = 0; time < TIMES; time += 1) {
      await work();
    }

    expect(seen.size).toBe(1);
    expect(client?.listenerCount('error')).toBe(listeners);
    expect(returned).toHaveBeenCalledTimes(TIMES + 1);
    expect(db.$client.idleCount).toBe(1);
    expect(onLost).not.toHaveBeenCalled();
  });
});
