import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ErrorBody } from '@open-lms/contracts';
import { createDb } from '@open-lms/db';
import { sql } from 'drizzle-orm';
import { testApp } from '../../__tests__/test-app.js';

const NOWHERE = createDb('postgres://lms:not-a-password@127.0.0.1:1/lms');

const working = (handler: () => Promise<unknown>) =>
  testApp((api) => {
    api.route({
      method: 'get',
      path: '/items',
      access: 'public',
      response: z.object({}),
      handler: async () => {
        await handler();
        return {};
      },
    });
  });

const answerOf = async (handler: () => Promise<unknown>) => {
  const { app, logged } = working(handler);
  const res = await request(app).get('/items');
  return { res, logged, error: ErrorBody.parse(res.body).error };
};

describe('work that the database does not do in time', () => {
  it.each([
    ['a query', () => NOWHERE.execute(sql`select 'private'`)],
    ['a transaction', () => NOWHERE.transaction((tx) => tx.execute(sql`select 'private'`))],
  ])('is answered 503 when %s gets no connection, and not logged here', async (_what, work) => {
    const { res, logged, error } = await answerOf(work);

    expect([res.status, res.headers['retry-after']]).toEqual([503, '5']);
    expect(error).toMatchObject({
      code: 'database_unavailable',
      message: 'The LMS is busy right now. Try again shortly.',
    });
    // The pool warns of it, once for all of them.
    expect(logged).toEqual([]);
  });

  it('is answered 503 when Postgres stopped the statement, and logged without its SQL', async () => {
    const failedQuery = Object.assign(new Error("Failed query: select 'private'\nparams: "), {
      query: "select 'private'",
      params: [],
      cause: Object.assign(new Error('canceling statement due to statement timeout'), {
        severity: 'ERROR',
        code: '57014',
      }),
    });
    const { res, logged, error } = await answerOf(() => Promise.reject(failedQuery));

    expect([res.status, res.headers['retry-after']]).toEqual([503, '5']);
    expect(error.code).toBe('database_unavailable');
    expect(logged).toEqual([
      expect.objectContaining({ level: 'error', error: 'database query failed <- 57014' }),
    ]);
    expect(JSON.stringify(logged)).not.toContain('private');
  });
});
