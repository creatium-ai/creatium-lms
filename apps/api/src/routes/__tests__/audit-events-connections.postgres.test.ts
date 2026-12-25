import request from 'supertest';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  openRealPostgres,
  seedEvent,
  seedOrganisation,
  type OpenTestDb,
  type RealPostgres,
} from '@open-lms/db/testing';
import { type Principal } from '../../auth/principal.js';
import { assignRequestId } from '../../http/request-context.js';
import { createApi } from '../../http/route.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { registerAuditEventRoutes } from '../audit-events.js';

// The embedded database of the other tests has one connection and no pool. This needs
// TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('the connections of a page of the audit log', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let admin: Principal;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'audit_connections');
    const db = real.db as unknown as OpenTestDb['db'];
    const org = await seedOrganisation(db);
    admin = await seedPrincipal({ db, close: real.close }, org, 'admin');
    await seedEvent(db, org, { at: '2026-12-01T10:10:00Z' });
    // Two that wait for work, or the page would be done while a second one still connects.
    await Promise.all([1, 2].map(() => real.pool.query('select pg_sleep(0.2)')));
  }, 60_000);
  afterAll(() => real.close());

  it.each(['', '?total=true'])('are never two at the same time, for "%s"', async (query) => {
    let held = 0;
    let most = 0;
    real.pool.on('acquire', () => {
      held += 1;
      most = Math.max(most, held);
    });
    real.pool.on('release', () => {
      held -= 1;
    });
    const app = express();
    app.use(assignRequestId);
    registerAuditEventRoutes(
      createApi(app, signedInAs(admin), () => undefined),
      () => real.db,
    );
    const res = await request(app).get(`/audit-events${query}`);
    real.pool.removeAllListeners('acquire').removeAllListeners('release');
    expect(res.status).toBe(200);
    expect({ most, held }).toEqual({ most: 1, held: 0 });
  });
});
