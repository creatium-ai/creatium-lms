import request from 'supertest';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditEventsPage } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { openTestDb, seedEvent, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type Principal } from '../../auth/principal.js';
import { errorHandler } from '../../http/error-handler.js';
import { assignRequestId, type LogEntry } from '../../http/request-context.js';
import { createApi } from '../../http/route.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { registerAuditEventRoutes } from '../audit-events.js';

let t: OpenTestDb;
let admin: Principal;
let manager: Principal;
const ACTOR = crypto.randomUUID();
const ALL = 7;

beforeAll(async () => {
  t = await openTestDb();
  const org = await seedOrganisation(t.db);
  const other = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
  manager = await seedPrincipal(t, org, 'manager');
  for (let minute = 10; minute < 10 + ALL; minute++) {
    const at = `2026-12-01T10:${minute}:00Z`;
    const seed = minute < 13 ? { at, actorId: ACTOR, action: 'role.given' } : { at };
    await seedEvent(t.db, org, seed);
    await seedEvent(t.db, other, seed);
  }
});
afterAll(() => t.close());

function get(principal: Principal, query: string, db: Database = t.db) {
  const logged: LogEntry[] = [];
  const app = express();
  app.use(assignRequestId);
  const log = (entry: LogEntry): void => {
    logged.push(entry);
  };
  registerAuditEventRoutes(createApi(app, signedInAs(principal), log), () => db);
  app.use(errorHandler(() => undefined));
  return { logged, sent: request(app).get(`/audit-events${query}`) };
}
const pageFor = async (query: string) => {
  const res = await get(admin, query).sent;
  expect(res.status).toBe(200);
  return AuditEventsPage.parse(res.body);
};

/** What a connection of a real pool says when its time limit ends a statement. */
const STOPPED = Object.assign(new Error('canceling statement'), { code: '57014' });

/** The test database, counting the transactions at work: each holds one connection of a pool. */
function watchedDb(stopped?: number) {
  const seen = { started: 0, open: 0, most: 0 };
  const transaction = async (...args: Parameters<Database['transaction']>): Promise<unknown> => {
    seen.started += 1;
    seen.open += 1;
    seen.most = Math.max(seen.most, seen.open);
    try {
      if (seen.started === stopped) {
        throw STOPPED;
      }
      return await t.db.transaction(...args);
    } finally {
      seen.open -= 1;
    }
  };
  return { seen, db: Object.assign(Object.create(t.db), { transaction }) as Database };
}

describe('what a page with the number costs', () => {
  it('is one connection at a time: the list first, then the count', async () => {
    const { seen, db } = watchedDb();
    const res = await get(admin, '?limit=3&total=true', db).sent;
    expect(res.body).toMatchObject({ total: ALL });
    expect(seen).toMatchObject({ started: 2, most: 1, open: 0 });
  });

  it('is never the page itself: it comes without the number when the count is stopped', async () => {
    const { logged, sent } = get(admin, '?limit=3&total=true', watchedDb(2).db);
    const res = await sent;
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(3);
    expect(res.body).not.toHaveProperty('total');
    expect(logged.find(({ msg }) => msg === 'audit log read')).toMatchObject({ counted: false });
  });

  it('is no count at all for a search that is refused', async () => {
    const { seen, db } = watchedDb(1);
    const res = await get(admin, '?limit=3&total=true', db).sent;
    expect(res.body).toMatchObject({ error: { code: 'query_too_broad' } });
    expect(seen.started).toBe(1);
  });
});

describe('how many records the log has', () => {
  it('is all of this organisation\u2019s and none of another\u2019s, on every page', async () => {
    const first = await pageFor('?limit=3&total=true');
    const second = await pageFor(`?limit=3&total=true&cursor=${first.nextCursor}`);
    expect([first.items.length, first.total]).toEqual([3, ALL]);
    expect([second.items.length, second.total]).toEqual([3, ALL]);
  });

  it.each([
    [`actorId=${ACTOR}`, 3],
    ['action=role.given', 3],
    ['from=2026-12-01T10:12:00Z&to=2026-12-01T10:15:00Z', 3],
    [`actorId=${ACTOR}&from=2026-12-01T10:12:00Z`, 1],
    [`actorId=${crypto.randomUUID()}`, 0],
  ])('is counted with the filter %s', async (filter, total) => {
    const page = await pageFor(`?limit=1&total=true&${filter}`);
    expect(page.total).toBe(total);
  });

  it('is not told to someone who may not read the log', async () => {
    const res = await get(manager, '?total=true').sent;
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('total');
  });

  it('is not counted for a client that does not ask, as Home and an older one do not', async () => {
    expect(await pageFor('?limit=5')).not.toHaveProperty('total');
    expect((await get(admin, '?total=yes').sent).status).toBe(400);
  });

  it.each([
    ['?total=true', true],
    ['', false],
  ])('is logged as counted or not, without the number, for "%s"', async (query, counted) => {
    const { logged, sent } = get(admin, query);
    await sent;
    const line = logged.find(({ msg }) => msg === 'audit log read');
    expect(line).toMatchObject({ counted });
    expect(line).not.toHaveProperty('total');
  });
});
