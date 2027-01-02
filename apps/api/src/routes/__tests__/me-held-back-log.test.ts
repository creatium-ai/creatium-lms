import { type Database } from '@open-lms/db';
import { DrizzleQueryError } from 'drizzle-orm';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { assignRequestId, type LogEntry } from '../../http/request-context.js';
import { createApi } from '../../http/route.js';
import { buildApiDocument } from '../../openapi/document.js';
import { shortCache } from '../../overview/cache.js';
import { registerMeRoutes } from '../me.js';

const HELD_BACK = 'admin roles held back, two-step missing';
const WAITING: Principal = { ...PERSON, adminNeedsCode: 'local' };
const OTHER_ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a09';
const LOST = new Error('Connection lost');
const HOUR_MS = 3_600_000;

/** `/me` for one signed-in person at a time, with every domain line it writes. */
function meApp(clock: { now: number } = { now: 0 }, db?: () => Database) {
  const logged: LogEntry[] = [];
  let principal = PERSON;
  const app = express();
  app.use(assignRequestId);
  const api = createApi(
    app,
    (req) => signedInAs(principal)(req),
    (entry) => logged.push(entry),
  );
  const told = shortCache<void>({ keepMs: HOUR_MS, maxEntries: 10, now: () => clock.now });
  registerMeRoutes(api, db, () => false, told);
  const me = (as: Principal) => {
    principal = as;
    return request(app).get('/me');
  };
  return { me, logged, api };
}

it('documents both optional catalog flags in the OpenAPI response', () => {
  const { document } = buildApiDocument(meApp().api.routes);
  const path = ['responses', '200', 'content', 'application/json', 'schema'];
  const get = document.paths['/me']?.get;
  for (const flag of ['hasCatalog', 'catalogCheckFailed']) {
    expect(get).toHaveProperty([...path, 'properties', flag, 'const'], true);
    expect(get).toHaveProperty([...path, 'required'], expect.not.arrayContaining([flag]));
  }
});

/** A database where the catalog can't be read. Community can: nobody turned it on. */
function withoutCatalog(): Database {
  const where = () => Promise.resolve([]);
  const execute = () =>
    Promise.reject(new DrizzleQueryError('select from course_catalog_settings', [PERSON.id], LOST));
  return { select: () => ({ from: () => ({ where }) }), execute } as unknown as Database;
}

it('warns and still answers when the catalog check fails', async () => {
  const { me, logged } = meApp(undefined, withoutCatalog);
  const res = await me(PERSON);
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ...PERSON, catalogCheckFailed: true });
  expect(logged).toMatchObject([
    { level: 'warn', msg: expect.stringMatching(/catalog/i), error: expect.any(String) },
  ]);
  expect(logged[0]).not.toHaveProperty('err');
  // The statement and what it was asked with stay out of the log.
  expect(logged[0].error).not.toMatch(/course_catalog_settings/);
  expect(logged[0].error).not.toContain(PERSON.id);
});

describe('GET /me when an admin role is held back for want of a one-time code', () => {
  it('answers as before: the line changes nothing in the answer', async () => {
    const res = await meApp().me(WAITING);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(WAITING);
  });

  it('writes one line with ids only, and not again while the same person keeps asking', async () => {
    const { me, logged } = meApp();
    const first = await me(WAITING);
    await me(WAITING);
    expect(logged).toEqual([
      {
        level: 'info',
        msg: HELD_BACK,
        signIn: 'local',
        reqId: first.headers['x-request-id'],
        userId: PERSON.id,
      },
    ]);
  });

  it('says when the person came through a school sign-in', async () => {
    const { me, logged } = meApp();
    await me({ ...PERSON, adminNeedsCode: 'school' });
    expect(logged).toMatchObject([{ msg: HELD_BACK, signIn: 'school' }]);
  });
});

describe('how often /me logs a missing code', () => {
  it('writes the line once for each person', async () => {
    const { me, logged } = meApp();
    await me(WAITING);
    await me({ ...WAITING, id: OTHER_ID });
    expect(logged.map((line) => line.userId)).toEqual([PERSON.id, OTHER_ID]);
  });

  it('writes it again once the quiet time is over', async () => {
    const clock = { now: 0 };
    const { me, logged } = meApp(clock);
    await me(WAITING);
    clock.now = HOUR_MS;
    await me(WAITING);
    expect(logged).toHaveLength(2);
  });

  it('writes nothing for a person whose roles are all in the answer', async () => {
    const { me, logged } = meApp();
    await me(PERSON);
    expect(logged).toEqual([]);
  });
});
