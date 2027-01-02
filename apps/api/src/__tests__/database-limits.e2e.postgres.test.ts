import { randomUUID } from 'node:crypto';
import { createDb, ping, type Db } from '@open-lms/db';
import {
  openFreezingPostgres,
  openRealPostgres,
  type OpenTestDb,
  type RealPostgres,
} from '@open-lms/db/testing';
import request, { type Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { noConnectionLog } from '../no-connection-log.js';
import { POSTGRES_URL } from './at-once.js';
import { ltiOptions } from './lti-tool.js';
import { openWorld, type Actor, type World } from './world.js';

const WAIT_MS = 300;
const LIMIT_MS = 300;
const up = () => Promise.resolve(true);

async function timed(sending: PromiseLike<Response>) {
  const start = performance.now();
  const res = await sending;
  return { res, tookMs: performance.now() - start };
}

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(POSTGRES_URL).toBeTruthy();
});

describe.skipIf(!POSTGRES_URL)(
  'the API on a database that is too slow',
  { timeout: 60_000 },
  () => {
    let real: RealPostgres;
    let url: string;
    let db: Db;
    let world: World;
    let admin: Actor;
    const warnings: Record<string, unknown>[] = [];

    beforeAll(async () => {
      real = await openRealPostgres(POSTGRES_URL ?? '', 'database_limits');
      url = real.pool.options.connectionString ?? '';
      db = createDb(url, {
        limits: { poolSize: 1, connectionWaitMs: WAIT_MS, statementLimitMs: LIMIT_MS },
        onNoConnection: noConnectionLog((entry) => warnings.push(entry)),
      });
      const close = async () => {
        await db.$client.end();
        await real.close();
      };
      const on = { db: db as unknown as OpenTestDb['db'], close };
      world = await openWorld({ on, lti: ltiOptions() });
      admin = await world.actor(['admin', 'auditor']);
    }, 60_000);
    afterAll(() => world.close());

    /** Does this while the only connection of the API is out. */
    async function whileBusy<T>(work: () => PromiseLike<T>): Promise<T> {
      const held = await db.$client.connect();
      try {
        return await work();
      } finally {
        held.release();
      }
    }

    const locked: { free: () => Promise<void> }[] = [];
    /** Every read of the table waits until the test is over. */
    async function lock(table: string): Promise<void> {
      const gate = await real.pool.connect();
      await gate.query('begin');
      await gate.query(`lock table "${table}" in access exclusive mode`);
      locked.push({
        free: async () => {
          await gate.query('rollback');
          gate.release();
        },
      });
    }
    afterEach(async () => {
      await Promise.all(locked.splice(0).map(({ free }) => free()));
    });

    it('answers 503 in time while the only connection is busy, with one warning for all', async () => {
      const ask = () => timed(admin.call('get', '/people'));
      const answers = await whileBusy(() => Promise.all(Array.from({ length: 5 }, ask)));

      for (const { res, tookMs } of answers) {
        expect([res.status, res.body.error.code]).toEqual([503, 'database_unavailable']);
        expect(res.headers['retry-after']).toBe('5');
        expect(tookMs).toBeLessThan(WAIT_MS + 1500);
      }
      expect(warnings).toEqual([expect.objectContaining({ level: 'warn', open: 1, idle: 0 })]);
      expect(world.logLines().filter(({ msg }) => msg === 'request failed')).toEqual([]);
      expect((await admin.call('get', '/people')).status).toBe(200);
    });

    it.each([
      [
        'a directory',
        'application/scim+json',
        () =>
          request(world.server)
            .get('/scim/v2/Users')
            .set('authorization', `Bearer scim_${randomUUID()}.${'x'.repeat(43)}`),
      ],
      [
        'the browser of a learner who opens a tool',
        'text/html',
        () =>
          request(world.server)
            .post('/lti/start')
            .type('form')
            .send({ launch: randomUUID(), key: 'key' }),
      ],
    ])('tells %s the same in its own format', async (_who, type, send) => {
      const before = world.logLines().length;
      const res = await whileBusy(send);

      expect([res.status, res.headers['retry-after'], res.type]).toEqual([503, '5', type]);
      const lines = world.logLines().slice(before);
      // Every request has a line of its own, which is all that names its route.
      expect(lines.filter((line) => !('route' in line))).toEqual([]);
    });

    it('answers 503 when a statement goes over the limit, and works again after that', async () => {
      await lock('users');
      const { res, tookMs } = await timed(admin.call('get', '/people'));

      expect([res.status, res.body.error.code]).toEqual([503, 'database_unavailable']);
      expect(tookMs).toBeLessThan(LIMIT_MS + 1500);
      await Promise.all(locked.splice(0).map(({ free }) => free()));
      expect((await admin.call('get', '/people')).status).toBe(200);
    });

    it('still says of the audit log that the search is too broad', async () => {
      await lock('audit_events');
      const { res, tookMs } = await timed(admin.call('get', '/audit-events'));

      expect([res.status, res.body.error.code]).toEqual([400, 'query_too_broad']);
      // Its own three seconds, not the shorter limit of every other statement.
      expect(tookMs).toBeGreaterThan(2500);
    });

    it('is not ready within a few seconds when the database hangs', async () => {
      const postgres = await openFreezingPostgres(url);
      const hanging = createDb(postgres.url, { limits: { poolSize: 1, connectionWaitMs: 5000 } });
      const app = createApp({ readiness: { database: () => ping(hanging), storage: up } });
      expect((await request(app).get('/ready')).status).toBe(200);

      postgres.freeze();
      for (const _time of [1, 2]) {
        const { res, tookMs } = await timed(request(app).get('/ready'));
        expect([res.status, res.body.checks]).toEqual([503, { database: false, storage: true }]);
        expect(tookMs).toBeLessThan(4000);
      }
      await postgres.close();
      await hanging.$client.end();
    });
  },
);
