import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { scimClient } from '../../__tests__/scim.js';
import { mountScim } from '../endpoint.js';
import { scimLimits } from '../limits.js';

const ERROR = 'urn:ietf:params:scim:api:messages:2.0:Error';
let t: OpenTestDb;
let token: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
  ({ token } = await scimClient(t, await seedOrganisation(t.db)));
  ({ token: other } = await scimClient(t, await seedOrganisation(t.db)));
});

afterAll(async () => {
  await t.close();
});

const appWith = (limits: { perToken?: number; refused?: number }, db = () => t.db) => {
  const app = express();
  mountScim(app, db, () => undefined, undefined, scimLimits(limits));
  return (bearer: string, from = '203.0.113.1') =>
    request(app)
      .get('/scim/v2/Users')
      .auth(bearer, { type: 'bearer' })
      .set({ Host: 'lms.test', 'X-Forwarded-For': from });
};

/** The same token with another secret. */
const wrongOf = (right: string) => `${right.slice(0, -2)}${right.endsWith('AA') ? 'BB' : 'AA'}`;

it('answers a directory that sends too much in the SCIM format, with the time to wait', async () => {
  const list = appWith({ perToken: 2 });
  await list(token).expect(200);
  await list(token).expect(200);
  const res = await list(token)
    .expect('Content-Type', /application\/scim\+json/)
    .expect('Cache-Control', 'no-store')
    .expect(429);
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
  expect(res.body).toEqual({
    schemas: [ERROR],
    status: '429',
    detail: 'Too many requests. Try again later',
  });
  await list(other).expect(200);
});

it('stops wrong tokens, while the right one goes on, also its first time', async () => {
  const list = appWith({ refused: 2 });
  await list('nonsense').expect(401);
  await list(wrongOf(token)).expect(401);
  await list('nonsense').expect(429);
  await list(wrongOf(token)).expect('Retry-After', /^\d+$/).expect(429);
  await list(token).expect(200);
  await list('nonsense', '203.0.113.2').expect(401);
});

it('counts the wrong tokens for one token from every address', async () => {
  const list = appWith({ refused: 2 });
  await list(token).expect(200);
  await list(wrongOf(token), '203.0.113.1').expect(401);
  await list(wrongOf(token), '203.0.113.2').expect(401);
  await list(wrongOf(token), '203.0.113.3').expect(429);
  await list(token).expect(200);
});

it('does not take a fault of its own for a wrong token', async () => {
  let isDown = true;
  const list = appWith({ refused: 1 }, () => {
    if (isDown) {
      throw new Error('no database');
    }
    return t.db;
  });
  await list(token).expect(500);
  await list(token).expect(500);
  isDown = false;
  await list('nonsense').expect(401);
});
